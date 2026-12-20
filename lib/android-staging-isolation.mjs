/**
 * Offline isolation checks for the local Android staging workflow (10S.52).
 * Reports flag states, project refs and key names only — never env values.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Must match PREVIEW_STAGING_SUPABASE_PROJECT_REF in lib/supabase-config.ts. */
export const STAGING_SUPABASE_PROJECT_REF = "jzlegcbotqfzevtczwhx";
/** Must match SUPABASE_PROJECT_REF in lib/supabase-config-constants.ts. */
export const PRODUCTION_SUPABASE_PROJECT_REF = "aehuszoadgqtbkxsliyy";
export const PRODUCTION_SITE_MARKERS = ["digitalmusicdatabase.com", "music-data-base.vercel.app"];

export const STAGING_BIND_HOST = "127.0.0.1";
export const DEFAULT_STAGING_PORT = 3010;
export const STAGING_ENV_FILENAME = ".env.staging.local";

export const REQUIRED_STAGING_FLAGS = [
    "MDB_LOCAL_SUPABASE_STAGING",
    "MDB_PREVIEW_SUPABASE_ENABLED",
    "NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED",
];
export const PRODUCTION_SUPABASE_OVERRIDE_FLAGS = [
    "MDB_PREVIEW_PWA_USE_PRODUCTION_SUPABASE",
    "NEXT_PUBLIC_MDB_PREVIEW_PWA_USE_PRODUCTION_SUPABASE",
];
export const PUBLIC_BETA_LOCK_ENV_KEYS = [
    "NEXT_PUBLIC_PUBLIC_BETA_PAID_SUBSCRIPTION_CHECKOUT_LOCKED",
    "NEXT_PUBLIC_PUBLIC_BETA_PAID_RINGTONE_PURCHASES_LOCKED",
    "NEXT_PUBLIC_PUBLIC_BETA_PAID_SALES_CHECKOUT_LOCKED",
    "NEXT_PUBLIC_PUBLIC_BETA_SPONSOR_CHECKOUT_LOCKED",
    "NEXT_PUBLIC_PUBLIC_BETA_PAYOUT_REQUESTS_LOCKED",
];
/** The launcher owns these; a staging env file must not set them. */
export const LAUNCHER_OWNED_ENV_KEYS = ["VERCEL_ENV", "VERCEL", "PORT", "HOSTNAME", "NODE_ENV"];
/** Live payment / messaging providers that must stay disabled for staging device tests. */
export const LIVE_PROVIDER_KEY_PATTERN =
    /STRIPE|PAYPAL|BRAINTREE|SQUARE|ADYEN|RESEND|SENDGRID|POSTMARK|MAILGUN|MAILCHIMP|MANDRILL|SPARKPOST|SMTP|EMAIL_SERVER|AWS_SES|SES_|TWILIO|VONAGE|NEXMO|MESSAGEBIRD|ONESIGNAL|FCM_|FIREBASE_SERVER|APNS|SLACK_WEBHOOK|DISCORD_WEBHOOK/;

const ENABLED = new Set(["1", "true", "yes"]);
const UNLOCKED = new Set(["0", "false", "no", "off"]);

function clean(value) {
    return String(value ?? "").trim().replace(/^["']|["']$/g, "");
}

export function isEnabledFlag(value) {
    return ENABLED.has(clean(value).toLowerCase());
}

/** Same line semantics as scripts/run-staging-dev.mjs (first `=` splits; `#` comments). */
export function parseEnvText(text) {
    const env = {};
    for (const line of String(text).split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        const i = t.indexOf("=");
        if (i < 0) continue;
        env[t.slice(0, i).trim()] = t.slice(i + 1).trim();
    }
    return env;
}

export function findStagingEnvFile(repoRoot) {
    return [join(repoRoot, STAGING_ENV_FILENAME), join(repoRoot, "..", STAGING_ENV_FILENAME)].find(existsSync) || "";
}

/** Returns `{ ref, role }` from an unsigned decode of a JWT payload, or null. Never returns the token. */
export function decodeJwtProjectClaims(value) {
    const token = clean(value);
    if (!token.startsWith("eyJ")) return null;
    try {
        const claims = JSON.parse(Buffer.from(token.split(".")[1] || "", "base64url").toString("utf8"));
        return { ref: String(claims.ref || ""), role: String(claims.role || "") };
    }
    catch {
        return null;
    }
}

export function supabaseRefFromUrl(value) {
    const match = clean(value).match(/^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/);
    return match ? match[1] : "";
}

/**
 * @param {Record<string, string>} env parsed staging env file
 * @returns {{ ok: boolean, checks: { name: string, ok: boolean, detail: string }[] }}
 */
export function assessStagingEnv(env) {
    const checks = [];
    const check = (name, ok, detail = "") => checks.push({ name, ok: Boolean(ok), detail });

    for (const key of REQUIRED_STAGING_FLAGS) {
        check(`flag ${key}`, isEnabledFlag(env[key]), key in env ? (isEnabledFlag(env[key]) ? "enabled" : "not enabled") : "missing");
    }
    const identity = clean(env.NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY).toLowerCase();
    check("browser identity preview-staging", identity === "preview-staging", identity || "missing");

    const urlRef = supabaseRefFromUrl(env.NEXT_PUBLIC_SUPABASE_URL);
    check("NEXT_PUBLIC_SUPABASE_URL is the staging project", urlRef === STAGING_SUPABASE_PROJECT_REF, urlRef ? `ref ${urlRef}` : "missing or not https://<ref>.supabase.co");

    const anon = decodeJwtProjectClaims(env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
    check(
        "anon key is a staging anon JWT",
        anon?.ref === STAGING_SUPABASE_PROJECT_REF && anon.role === "anon",
        anon ? `ref ${anon.ref || "none"}, role ${anon.role || "none"}` : (env.NEXT_PUBLIC_SUPABASE_ANON_KEY ? "set; project not verifiable" : "missing"),
    );
    const service = decodeJwtProjectClaims(env.SUPABASE_SERVICE_ROLE_KEY);
    check(
        "service-role key is a staging service_role JWT",
        service?.ref === STAGING_SUPABASE_PROJECT_REF && service.role === "service_role",
        service ? `ref ${service.ref || "none"}, role ${service.role || "none"}` : (env.SUPABASE_SERVICE_ROLE_KEY ? "set; project not verifiable" : "missing"),
    );

    const overrides = PRODUCTION_SUPABASE_OVERRIDE_FLAGS.filter((key) => isEnabledFlag(env[key]));
    check("no Production Supabase override flag", overrides.length === 0, overrides.join(", ") || "none");

    const productionValues = Object.entries(env)
        .filter(([, value]) => {
            const v = clean(value).toLowerCase();
            return v.includes(PRODUCTION_SUPABASE_PROJECT_REF) || PRODUCTION_SITE_MARKERS.some((m) => v.includes(m));
        })
        .map(([key]) => key);
    check("no Production project ref or site URL in any value", productionValues.length === 0, productionValues.join(", ") || "none");

    const providers = Object.keys(env).filter((key) => LIVE_PROVIDER_KEY_PATTERN.test(key) && clean(env[key]) !== "");
    check("no live payment or messaging provider credentials", providers.length === 0, providers.join(", ") || "none");

    const unlocked = PUBLIC_BETA_LOCK_ENV_KEYS.filter((key) => UNLOCKED.has(clean(env[key]).toLowerCase()));
    check("no public beta payment lock disabled", unlocked.length === 0, unlocked.join(", ") || "none");

    const launcherOwned = LAUNCHER_OWNED_ENV_KEYS.filter((key) => key in env);
    check("no launcher-owned keys in staging file", launcherOwned.length === 0, launcherOwned.join(", ") || "none");

    return { ok: checks.every((c) => c.ok), checks };
}

export function stagingCapacitorTarget(port = DEFAULT_STAGING_PORT) {
    return `http://localhost:${port}`;
}

export function parseStagingPort(value) {
    if (value === undefined || value === "") return DEFAULT_STAGING_PORT;
    const text = String(value).trim();
    if (!/^\d+$/.test(text)) return null;
    const port = Number(text);
    return port >= 1024 && port <= 65535 ? port : null;
}

/**
 * The phone reaches the host only through `adb reverse tcp:<port> tcp:<port>`.
 * @param {{ bindHost: string, port: number | null, capTarget: string }} target
 */
export function assessStagingAppTarget({ bindHost, port, capTarget }) {
    const checks = [];
    const check = (name, ok, detail = "") => checks.push({ name, ok: Boolean(ok), detail });
    check("server binds loopback only", bindHost === STAGING_BIND_HOST, bindHost || "missing");
    check("server port valid (1024-65535)", port !== null, port === null ? "invalid" : String(port));
    let url = null;
    try {
        url = new URL(capTarget);
    }
    catch {
        url = null;
    }
    const loopback = Boolean(url) && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
    check(
        "app target is the local staging server",
        Boolean(url) && url.protocol === "http:" && loopback && url.port === String(port) && (url.pathname === "/" || url.pathname === ""),
        url ? `${url.protocol}//${url.hostname}:${url.port || "default"}` : "unparseable",
    );
    return { ok: checks.every((c) => c.ok), checks };
}

/**
 * Runs the real resolvers in a child process with only the staging file env plus the
 * launcher's VERCEL_ENV=preview. Network APIs are disabled in the child.
 * @returns {{ ok: boolean, checks: { name: string, ok: boolean, detail: string }[] }}
 */
export function assessStagingResolverSelection(repoRoot, env, { spawnImpl = spawnSync } = {}) {
    const childEnv = { PATH: process.env.PATH || "", HOME: process.env.HOME || "", ...env, VERCEL_ENV: "preview", VERCEL: "1" };
    const guard = "globalThis.fetch=async()=>{throw new Error('NETWORK_BLOCKED')};"
        + "const net=require('node:net');net.Socket.prototype.connect=function(){throw new Error('NETWORK_BLOCKED')};";
    const script = guard
        + "const {createTsJiti}=await import(process.argv[1]);"
        + "const c=createTsJiti()('./supabase-config.ts');"
        + "const pick=(fn)=>{try{const s=fn();return{mode:s.mode,ref:s.projectRef}}catch(e){return{error:String(e.message).slice(0,160)}}};"
        + "process.stdout.write(JSON.stringify({server:pick(c.resolveServerSupabaseProjectSelection),browser:pick(c.resolveBrowserSupabaseProjectSelection)}));";
    const result = spawnImpl(process.execPath, ["--input-type=module", "-e", `import{createRequire}from'node:module';const require=createRequire(import.meta.url);${script}`, join(repoRoot, "lib/test-ts-jiti.mjs")], {
        cwd: repoRoot,
        env: childEnv,
        encoding: "utf8",
        timeout: 60000,
    });
    const checks = [];
    let parsed = null;
    try {
        parsed = JSON.parse(String(result.stdout || "").trim());
    }
    catch {
        parsed = null;
    }
    if (!parsed) {
        checks.push({ name: "resolver check ran", ok: false, detail: `exit ${result.status ?? "unknown"}` });
        return { ok: false, checks };
    }
    for (const side of ["server", "browser"]) {
        const s = parsed[side] || {};
        const ok = s.mode === "preview-staging" && s.ref === STAGING_SUPABASE_PROJECT_REF;
        checks.push({
            name: `${side} resolver selects staging`,
            ok,
            detail: s.error ? `throws: ${s.error}` : `${s.mode} ${s.ref}`,
        });
    }
    return { ok: checks.every((c) => c.ok), checks };
}

/**
 * Builds (but does not run) the staging dev-server launch.
 * @param {string} repoRoot
 * @param {Record<string, string | undefined>} processEnv
 */
export function buildStagingLaunchPlan(repoRoot, processEnv) {
    const envPath = findStagingEnvFile(repoRoot);
    const port = parseStagingPort(processEnv.PORT);
    const capTarget = stagingCapacitorTarget(port ?? DEFAULT_STAGING_PORT);
    const failures = [];
    let fileEnv = {};
    if (!envPath) {
        failures.push(`Missing ${STAGING_ENV_FILENAME} (expected in app root or parent clone root).`);
    } else {
        try {
            fileEnv = parseEnvText(readFileSync(envPath, "utf8"));
        }
        catch {
            failures.push(`${STAGING_ENV_FILENAME} is not readable.`);
        }
    }
    const env = { ...processEnv, ...fileEnv, VERCEL_ENV: "preview", VERCEL: "1", PORT: String(port ?? "") };
    return {
        envPath,
        fileEnv,
        port,
        capTarget,
        failures,
        env,
        command: "npm",
        args: ["run", "dev", "--", "-p", String(port ?? ""), "-H", STAGING_BIND_HOST],
    };
}

/**
 * Full offline preflight. Hard-fails on any missing, contradictory or Production-pointing value.
 * @returns {{ ok: boolean, plan: ReturnType<typeof buildStagingLaunchPlan>, sections: Record<string, { ok: boolean, checks: { name: string, ok: boolean, detail: string }[] }> }}
 */
export function runStagingPreflight(repoRoot, processEnv, { resolver = assessStagingResolverSelection } = {}) {
    const plan = buildStagingLaunchPlan(repoRoot, processEnv);
    const sections = {
        file: {
            ok: plan.failures.length === 0,
            checks: [{ name: "staging env file readable", ok: plan.failures.length === 0, detail: plan.failures[0] || "found" }],
        },
    };
    if (sections.file.ok) {
        sections.env = assessStagingEnv(plan.fileEnv);
        sections.target = assessStagingAppTarget({ bindHost: plan.args[plan.args.indexOf("-H") + 1], port: plan.port, capTarget: plan.capTarget });
        sections.resolver = sections.env.ok ? resolver(repoRoot, plan.fileEnv) : {
            ok: false,
            checks: [{ name: "resolver check", ok: false, detail: "skipped: staging env checks failed" }],
        };
    }
    return { ok: Object.values(sections).every((s) => s.ok), plan, sections };
}

export function formatPreflightReport(result) {
    const lines = [];
    for (const [section, { checks }] of Object.entries(result.sections)) {
        for (const c of checks) lines.push(`${c.ok ? "PASS" : "FAIL"}  [${section}] ${c.name}${c.detail ? ` — ${c.detail}` : ""}`);
    }
    lines.push(`ANDROID_STAGING_PREFLIGHT=${result.ok ? "PASS" : "FAIL"}`);
    if (result.ok) {
        lines.push(`STAGING_SERVER=http://${STAGING_BIND_HOST}:${result.plan.port}`);
        lines.push(`DEVICE_COMMAND=npx cap run android --live-reload --host localhost --port ${result.plan.port} --forwardPorts ${result.plan.port}:${result.plan.port} --target <device-id>`);
    }
    return lines;
}
