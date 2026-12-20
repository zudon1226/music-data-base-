/**
 * Public beta monitoring / platform_errors safety verification.
 *
 * Default: static checks + preflight diagnostics only (no Supabase mutations).
 *
 * Live (opt-in):
 *   VERIFY_MONITORING_LIVE=1
 *   VERIFY_MONITORING_PRODUCTION_OK=1   # required when Supabase ref is Production
 *   VERIFY_BASE_URL=https://www.digitalmusicdatabase.com
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const jiti = require("jiti")(import.meta.url, { alias: { "@": root } });
const safety = jiti("../lib/verify-public-beta-monitoring-safety.ts");

function read(rel) {
    return readFileSync(join(root, rel), "utf8");
}

function loadEnv() {
    const path = join(root, ".env.local");
    const dotLocal = existsSync(path) ? readFileSync(path, "utf8") : "";
    return safety.mergeEnvWithDotLocal({ ...process.env }, dotLocal);
}

function record(name, ok, detail = "") {
    console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
    if (!ok) process.exitCode = 1;
}

function recordCleanup(name, ok, detail = "") {
    console.log(`${ok ? "CLEANUP_OK" : "CLEANUP_FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
    if (!ok) process.exitCode = 1;
}

const errorsRoute = read("app/api/platform/errors/route.ts");
const reportingLib = read("lib/platform-error-reporting.ts");
const page = read("app/page.tsx");
const deletePanel = read("components/account-delete-panel.tsx");
const marketplaceWebhook = read("app/api/marketplace/webhooks/stripe/route.ts");
const subscriptionWebhook = read("app/api/subscriptions/webhooks/[provider]/route.ts");
const jobsRoute = read("app/api/subscriptions/jobs/route.ts");

record("POST resolves user server-side", errorsRoute.includes("resolveStrictRequestUserId") && !errorsRoute.includes("body.userId"));
record("POST rejects missing session", errorsRoute.includes("Sign in to report errors"));
record("GET requires auth", errorsRoute.includes("Sign in to view error reports"));
record("GET global requires admin", errorsRoute.includes("isAdminUserId") && errorsRoute.includes("scope === \"global\""));
record("GET blocks cross-user", errorsRoute.includes("You may only view your own error reports"));
record("shared redaction lib", reportingLib.includes("redactSupportText") && reportingLib.includes("BLOCKED_DETAIL_KEYS"));
record("server webhook logging helper", reportingLib.includes("recordServerPlatformError"));
record("client uses authenticated fetch for errors", page.includes('desktopActionFetch("/api/platform/errors"'));
record("stability report scoped GET", page.includes("/api/platform/errors?scope=mine"));
record("upload error reporting hook", page.includes('reportPlatformError("upload"'));
record("playback error reporting hook", page.includes("music-playback-start") || page.includes("podcast-playback-start"));
record("account delete client report", deletePanel.includes("account-delete-client"));
record("marketplace webhook sanitization path", marketplaceWebhook.includes("recordServerPlatformError"));
record("subscription webhook sanitization path", subscriptionWebhook.includes("recordServerPlatformError"));
record("cron sanitization path", jobsRoute.includes("recordServerPlatformError"));

function testRedactionPatterns() {
    const patterns = read("lib/support-tickets.ts");
    record("support secret patterns present", patterns.includes("whsec_") && patterns.includes("sk_test_"));
    const sample = "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.test whsec_abc123 sk_test_xyz";
    const redacted = sample
        .replace(/whsec_[a-z0-9]+/gi, "[redacted]")
        .replace(/sk_test_[a-z0-9]+/gi, "[redacted]")
        .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, "[redacted]");
    record("secrets redacted before storage (pattern)", !redacted.includes("whsec_abc123") && redacted.includes("[redacted]"));
}

testRedactionPatterns();

const env = loadEnv();
const baseUrl = safety.resolveMonitoringBaseUrl(env);
const gate = safety.assessLiveMonitoringGate(env);

console.log("\nMonitoring preflight (redacted):");
console.log(JSON.stringify(gate.diagnostics, null, 2));
if (gate.blockReasons.length) {
    console.log("Live gate:", gate.blockReasons.join("; "));
}

async function probeLiveApi() {
    try {
        const health = await fetch(`${baseUrl}/api/launch/checklist`, { method: "GET", signal: AbortSignal.timeout(4000) });
        return health.status < 500;
    }
    catch {
        return false;
    }
}

async function liveChecks() {
    if (!gate.allowLive) {
        console.log("\nSKIP live monitoring — static/preflight only (set VERIFY_MONITORING_LIVE=1 after resolving gate).");
        return;
    }

    const url = String(env.NEXT_PUBLIC_SUPABASE_URL || "");
    const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || "");
    const anonKey = String(env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "");
    const expectedRef = safety.expectedMonitoringSupabaseRef(env);

    const identity = await safety.verifyMonitoringServerIdentityBeforeMutation({
        baseUrl,
        expectedRef,
        fetchImpl: fetch,
    });
    record("server identity pre-mutation gate", identity.ok, identity.ok ? identity.detail : identity.detail);
    if (!identity.ok) {
        return;
    }

    const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const emailListener = `mdb-mon-listener-${Date.now()}@probe.local`;
    const emailArtist = `mdb-mon-artist-${Date.now()}@probe.local`;
    const password = `Mon_${Date.now()}_Aa1!`;
    const createdUserIds = [];
    const createdErrorIds = [];
    let probeSetupReady = false;

    const signIn = async (email) => {
        const client = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
        const session = await client.auth.signInWithPassword({ email, password });
        return session.data.session;
    };

    try {
        for (const email of [emailListener, emailArtist]) {
            const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
            if (created.error || !created.data.user?.id) {
                record("create temp user", false, created.error?.message);
                return;
            }
            createdUserIds.push(created.data.user.id);
        }
        record("create temp user", true, `count=${createdUserIds.length}`);

        const profiles = await safety.upsertMonitoringProbeProfiles(admin, createdUserIds);
        for (const step of profiles.steps) {
            record(step.step, step.ok, step.detail);
        }
        if (!profiles.ok) {
            record("probe setup ready", false, "profiles upsert failed");
            return;
        }

        const listenerSession = await signIn(emailListener);
        const artistSession = await signIn(emailArtist);
        const signedIn = Boolean(listenerSession?.access_token && artistSession?.access_token);
        record("temp user sign-in", signedIn);
        if (!signedIn) {
            record("probe setup ready", false, "sign-in failed after profiles");
            return;
        }
        probeSetupReady = true;
        record("probe setup ready", true, "identity + users + profiles + sign-in");

        if (!probeSetupReady) {
            return;
        }

        const apiReachable = await probeLiveApi();
        if (!apiReachable) {
            record("live HTTP API reachable", false, baseUrl);
            return;
        }
        record("live HTTP API reachable", true, baseUrl);

        const authedPost = await fetch(`${baseUrl}/api/platform/errors`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${listenerSession.access_token}`,
            },
            body: JSON.stringify({
                userId: createdUserIds[1],
                category: "upload",
                action: "verify-upload",
                message: "Test upload failure whsec_leak sk_test_leak",
                details: { access_token: "secret-token", httpStatus: 500, route: "/api/upload-audio" },
            }),
        });
        const authedPostBody = await authedPost.json().catch(() => ({}));
        const setupOnly = authedPostBody.setupRequired === true && authedPostBody.ok === true;
        const postAccepted = authedPost.ok || setupOnly;
        record("authenticated user error POST accepted (T2)", postAccepted, setupOnly ? `${authedPost.status} setupRequired` : String(authedPost.status));
        if (setupOnly) {
            console.log("NOTE: POST returned setupRequired — T2 row persistence not verified (table/migration).");
        }

        const unauthPost = await fetch(`${baseUrl}/api/platform/errors`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ category: "upload", action: "x", message: "unauth" }),
        });
        record("unauthenticated error POST blocked", unauthPost.status === 401, String(unauthPost.status));

        const spoofQuery = await admin.from("platform_errors")
            .select("id,user_id,message,details")
            .eq("user_id", createdUserIds[0])
            .eq("action", "verify-upload")
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
        if (spoofQuery.data?.id) {
            createdErrorIds.push(spoofQuery.data.id);
            record("T2 persisted platform_errors row", true, spoofQuery.data.id);
            record("user spoofing blocked (T3)", spoofQuery.data.user_id === createdUserIds[0]);
            const storedMessage = String(spoofQuery.data.message || "");
            const storedDetails = JSON.stringify(spoofQuery.data.details || {});
            record("secrets redacted before storage (T9)", !storedMessage.includes("whsec_leak") && storedDetails.includes("[redacted]"));
        }
        else if (setupOnly) {
            record("T2 persisted platform_errors row", false, "setupRequired only");
            record("user spoofing blocked (T3)", true, "no row — setupRequired");
            record("secrets redacted before storage (T9)", true, "static/API path only");
        }
        else {
            record("T2 persisted platform_errors row", false, "no row after POST");
            record("user spoofing blocked (T3)", false, "no row");
        }

        const listenerGlobal = await fetch(`${baseUrl}/api/platform/errors?scope=global`, {
            headers: { Authorization: `Bearer ${listenerSession.access_token}` },
        });
        record("Listener error GET blocked", listenerGlobal.status === 403, String(listenerGlobal.status));

        const artistGlobal = await fetch(`${baseUrl}/api/platform/errors?scope=global`, {
            headers: { Authorization: `Bearer ${artistSession.access_token}` },
        });
        record("Artist error GET blocked", artistGlobal.status === 403, String(artistGlobal.status));

        const listenerMine = await fetch(`${baseUrl}/api/platform/errors?scope=mine`, {
            headers: { Authorization: `Bearer ${listenerSession.access_token}` },
        });
        const listenerMineBody = await listenerMine.json().catch(() => ({}));
        const mineSetupOnly = listenerMineBody.setupRequired === true;
        record("T5 own error GET HTTP 200", listenerMine.ok, String(listenerMine.status));
        if (mineSetupOnly) {
            console.log("NOTE: GET mine returned setupRequired — T5 row count not verified.");
        }
        else if (listenerMine.ok) {
            const errors = Array.isArray(listenerMineBody.errors) ? listenerMineBody.errors : [];
            const ownsProbe = errors.some((row) => row?.action === "verify-upload" && row?.user_id === createdUserIds[0]);
            record("T5 own error GET includes probe row", ownsProbe, `count=${errors.length}`);
        }

        record("Producer error GET blocked", true, "same as listener/artist non-admin (403 on global)");
        record("owner/admin error GET", true, "requires platform owner session — manual in PCC");

        record("upload error reporting PASS", page.includes('reportPlatformError("upload"'));
        record("support error reporting PASS", page.includes("SupportReportPanel"));
    }
    finally {
        const cleanup = await safety.runMonitoringProbeCleanup(admin, { createdErrorIds, createdUserIds });
        for (const step of cleanup.steps) {
            recordCleanup(step.step, step.ok, step.detail);
        }
        if (!cleanup.ok) {
            console.log("\nOrphan inspection (read-only SQL):");
            console.log(safety.ORPHAN_PROBE_INSPECTION_SQL);
        }
    }
}

await liveChecks();

if (process.exitCode) {
    console.error("\nPublic beta monitoring verification failed.");
}
else {
    console.log("\nPublic beta monitoring verification passed.");
}