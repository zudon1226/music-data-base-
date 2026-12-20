/**
 * Staging-only device-test accounts (10S.58).
 * Creates or verifies dedicated listener and creator accounts in the staging Supabase
 * project through the app's own signup activation APIs on the local staging server.
 * Never prints passwords, tokens, or keys; network access is limited to the staging
 * project and the loopback staging server.
 */
import { randomInt } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";

import { assessStagingEnv, DEFAULT_STAGING_PORT, STAGING_SUPABASE_PROJECT_REF } from "./android-staging-isolation.mjs";
import { getSignupRequiredPolicyTypes, LEGAL_POLICY_VERSION } from "./legal-signup-validation.mjs";

export const STAGING_DEVICE_TEST_MARKER = "phase-10s58";
export const STAGING_SUPABASE_ORIGIN = `https://${STAGING_SUPABASE_PROJECT_REF}.supabase.co`;
export const STAGING_APP_ORIGIN = `http://127.0.0.1:${DEFAULT_STAGING_PORT}`;
export const DEFAULT_CREDENTIALS_PATH = join(homedir(), ".config", "mdb-android", "staging-device-test-accounts.env");

/** `test.local` is a temporary-test domain in lib/test-account-cleanup-service.ts. */
export const ACCOUNT_SPECS = [
    { key: "LISTENER", email: "mdb-device-listener@test.local", accountType: "listener", displayName: "MDB Device Test Listener" },
    { key: "CREATOR", email: "mdb-device-creator@test.local", accountType: "artist", displayName: "MDB Device Test Creator" },
];

const PASSWORD_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

function clean(value) {
    return String(value ?? "").trim().replace(/^["']|["']$/g, "");
}

/** Phone-typeable: `Mdb-xxxx-xxxx-xxxx-xxxx-N` (16 chars from a 32-symbol alphabet, 80 bits). */
export function generateTypeablePassword(randomIntImpl = randomInt) {
    const groups = [];
    for (let g = 0; g < 4; g += 1) {
        let group = "";
        for (let i = 0; i < 4; i += 1) group += PASSWORD_ALPHABET[randomIntImpl(PASSWORD_ALPHABET.length)];
        groups.push(group);
    }
    return `Mdb-${groups.join("-")}-${randomIntImpl(10)}`;
}

/** Wraps fetch so only the listed origins are reachable. */
export function createGuardedFetch(baseFetch, allowedOrigins) {
    const allowed = new Set(allowedOrigins);
    return async (input, init) => {
        const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url;
        let origin = "(unparseable)";
        try {
            origin = new URL(String(raw)).origin;
        } catch {
            // fall through to block
        }
        if (!allowed.has(origin)) throw new Error(`NETWORK_BLOCKED ${origin}`);
        return baseFetch(input, init);
    };
}

/** Validates the staging env with the 10S.52 preflight rules and returns the staging target. */
export function resolveStagingTarget(env) {
    const assessment = assessStagingEnv(env);
    if (!assessment.ok) {
        return { ok: false, issues: assessment.checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`) };
    }
    const supabaseUrl = clean(env.NEXT_PUBLIC_SUPABASE_URL).replace(/\/+$/, "");
    if (supabaseUrl !== STAGING_SUPABASE_ORIGIN) {
        return { ok: false, issues: ["NEXT_PUBLIC_SUPABASE_URL is not the staging origin"] };
    }
    return {
        ok: true,
        supabaseUrl,
        anonKey: clean(env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
        serviceKey: clean(env.SUPABASE_SERVICE_ROLE_KEY),
    };
}

export function credentialKeys(spec) {
    return { email: `MDB_STAGING_DEVICE_${spec.key}_EMAIL`, password: `MDB_STAGING_DEVICE_${spec.key}_PASSWORD` };
}

export function parseCredentialsText(text) {
    const values = {};
    for (const line of String(text || "").split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        const i = t.indexOf("=");
        if (i > 0) values[t.slice(0, i)] = t.slice(i + 1);
    }
    return values;
}

export function formatCredentialsText(credentials) {
    const lines = [
        `# MDB staging device-test accounts (${STAGING_DEVICE_TEST_MARKER}).`,
        `# Supabase project ${STAGING_SUPABASE_PROJECT_REF} (staging) ONLY. Never use on Production. Do not commit or paste.`,
    ];
    for (const spec of ACCOUNT_SPECS) {
        const keys = credentialKeys(spec);
        const entry = credentials[spec.key];
        if (!entry) continue;
        lines.push(`${keys.email}=${entry.email}`, `${keys.password}=${entry.password}`);
    }
    return `${lines.join("\n")}\n`;
}

/** Expected rows after the app's own activation (lib/signup-account-activation.ts). */
export function expectedAccountState(accountType) {
    if (accountType === "listener") {
        return { profileAccountType: "listener", activeRoles: [], marker: "mdb_signup_account_type=listener", policies: getSignupRequiredPolicyTypes("listener") };
    }
    return { profileAccountType: accountType, activeRoles: [accountType], marker: `mdb_signup_account_type=${accountType}`, policies: getSignupRequiredPolicyTypes(accountType) };
}

export function evaluateAccountState(spec, { profile, member, roles, legal }) {
    const expected = expectedAccountState(spec.accountType);
    const checks = [];
    const check = (name, ok, detail) => checks.push({ name, ok: Boolean(ok), detail });
    check("profiles row", Boolean(profile), profile ? "present" : "missing");
    check("profiles.account_type", profile?.account_type === expected.profileAccountType, String(profile?.account_type ?? "none"));
    check("profiles.is_admin false", profile?.is_admin === false, String(profile?.is_admin ?? "none"));
    check("founding_members approved", member?.approval_status === "approved", String(member?.approval_status ?? "none"));
    check("founding_members not invite-based", member ? member.invite_id == null : false, member ? (member.invite_id == null ? "invite_id null" : "invite_id set") : "none");
    check("founding_members signup marker", member?.social_link === expected.marker, String(member?.social_link ?? "none"));
    const active = (roles || []).filter((r) => r.status === "active").map((r) => r.role).sort();
    check("active user_roles", JSON.stringify(active) === JSON.stringify([...expected.activeRoles].sort()), active.join(",") || "none");
    const accepted = new Set((legal || []).filter((r) => r.policy_version === LEGAL_POLICY_VERSION).map((r) => r.policy_type));
    const missing = expected.policies.filter((p) => !accepted.has(p));
    check(`legal acceptances ${LEGAL_POLICY_VERSION}`, missing.length === 0, missing.length ? `missing ${missing.join(",")}` : expected.policies.join(","));
    return checks;
}

function safeMessage(body, status) {
    const text = String(body?.msg || body?.error_description || body?.error || body?.message || `HTTP ${status}`);
    return text.replace(/eyJ[A-Za-z0-9._-]+/g, "[redacted]").slice(0, 160);
}

async function readJson(response) {
    return response.json().catch(() => ({}));
}

function createClients(fetchImpl, target, appOrigin) {
    const serviceHeaders = { apikey: target.serviceKey, Authorization: `Bearer ${target.serviceKey}`, "Content-Type": "application/json" };
    const admin = async (method, path, body) => {
        const response = await fetchImpl(`${target.supabaseUrl}${path}`, { method, headers: serviceHeaders, body: body ? JSON.stringify(body) : undefined });
        return { status: response.status, body: await readJson(response) };
    };
    const rest = async (table, query) => {
        const response = await fetchImpl(`${target.supabaseUrl}/rest/v1/${table}?${query}`, { headers: serviceHeaders });
        const body = await readJson(response);
        if (!response.ok) throw new Error(`staging read ${table} failed: ${safeMessage(body, response.status)}`);
        return body;
    };
    const auth = async (path, { body, bearer } = {}) => {
        const headers = { apikey: target.anonKey, "Content-Type": "application/json" };
        if (bearer) headers.Authorization = `Bearer ${bearer}`;
        const response = await fetchImpl(`${target.supabaseUrl}${path}`, { method: "POST", headers, body: body ? JSON.stringify(body) : undefined });
        return { status: response.status, body: await readJson(response) };
    };
    const app = async (method, path, { bearer, body } = {}) => {
        const headers = { Authorization: `Bearer ${bearer}` };
        if (body) headers["Content-Type"] = "application/json";
        const response = await fetchImpl(`${appOrigin}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
        return { status: response.status, body: await readJson(response) };
    };
    return { admin, rest, auth, app };
}

async function findAuthUserByEmail(admin, email) {
    for (let page = 1; page <= 20; page += 1) {
        const { status, body } = await admin("GET", `/auth/v1/admin/users?page=${page}&per_page=200`);
        if (status !== 200) throw new Error(`staging admin user list failed: ${safeMessage(body, status)}`);
        const users = Array.isArray(body.users) ? body.users : [];
        const match = users.find((u) => String(u.email || "").toLowerCase() === email.toLowerCase());
        if (match) return match;
        if (users.length < 200) return null;
    }
    throw new Error("staging admin user list exceeded 20 pages");
}

async function readAccountRows(rest, userId) {
    const [profiles, members, roles, legal] = await Promise.all([
        rest("profiles", `select=account_type,is_admin&id=eq.${userId}`),
        rest("founding_members", `select=approval_status,invite_id,social_link&user_id=eq.${userId}`),
        rest("user_roles", `select=role,status&user_id=eq.${userId}`),
        rest("legal_acceptances", `select=policy_type,policy_version&user_id=eq.${userId}`),
    ]);
    return { profile: profiles[0] || null, member: members[0] || null, roles, legal };
}

/**
 * @param {{ checkOnly?: boolean, storedPassword?: string, generatePassword?: () => string }} options
 */
export async function provisionAccount(spec, { fetchImpl, target, appOrigin = STAGING_APP_ORIGIN, storedPassword = "", checkOnly = false, generatePassword = generateTypeablePassword }) {
    const { admin, rest, auth, app } = createClients(fetchImpl, target, appOrigin);
    const result = { key: spec.key, email: spec.email, accountType: spec.accountType, action: "", userIdPrefix: "", password: "", steps: [], checks: [], ok: false };
    const step = (name, ok, detail = "") => result.steps.push({ name, ok: Boolean(ok), detail });

    let user = await findAuthUserByEmail(admin, spec.email);
    let password = storedPassword;
    if (user && user.app_metadata?.mdb_device_test !== STAGING_DEVICE_TEST_MARKER) {
        result.action = "refused";
        step("existing account is not a device-test account", false, "left untouched");
        return result;
    }
    if (!user) {
        if (checkOnly) {
            result.action = "missing";
            step("account exists", false, "not provisioned");
            return result;
        }
        password = generatePassword();
        const created = await admin("POST", "/auth/v1/admin/users", {
            email: spec.email,
            password,
            email_confirm: true,
            user_metadata: { displayName: spec.displayName, role: "listener", requestedAccountType: spec.accountType, pendingInviteCode: "" },
            app_metadata: { mdb_device_test: STAGING_DEVICE_TEST_MARKER },
        });
        if (created.status !== 200 || !created.body?.id) {
            result.action = "create_failed";
            step("create confirmed auth user", false, safeMessage(created.body, created.status));
            return result;
        }
        user = created.body;
        result.action = "created";
        step("create confirmed auth user (no email sent)", true);
    } else {
        result.action = "reused";
    }
    result.userIdPrefix = String(user.id).slice(0, 8);

    let session = password ? await auth("/auth/v1/token?grant_type=password", { body: { email: spec.email, password } }) : { status: 0, body: {} };
    if (session.status !== 200 && result.action === "reused") {
        if (checkOnly) {
            step("password sign-in with stored credentials", false, password ? safeMessage(session.body, session.status) : "no stored password");
            return result;
        }
        password = generatePassword();
        const rotated = await admin("PUT", `/auth/v1/admin/users/${user.id}`, { password });
        step("rotate password (stored credentials missing or stale)", rotated.status === 200, rotated.status === 200 ? "" : safeMessage(rotated.body, rotated.status));
        if (rotated.status !== 200) return result;
        result.action = "rotated";
        session = await auth("/auth/v1/token?grant_type=password", { body: { email: spec.email, password } });
    }
    step("password sign-in (staging Auth)", session.status === 200, session.status === 200 ? "" : safeMessage(session.body, session.status));
    if (session.status !== 200) return result;
    result.password = password;
    const bearer = session.body.access_token;

    try {
        const gatePath = `/api/notifications?userId=${encodeURIComponent(user.id)}`;
        const before = await readAccountRows(rest, user.id);
        const alreadyActive = evaluateAccountState(spec, before).every((c) => c.ok);
        if (!alreadyActive) {
            if (checkOnly) {
                result.checks = evaluateAccountState(spec, before);
                step("account already activated", false, "check-only mode");
                return result;
            }
            const pre = await app("GET", gatePath, { bearer });
            step("beta gate denies before activation", pre.status === 403 && pre.body?.foundingAccessDenied === true, `HTTP ${pre.status}`);

            const ensured = await app("POST", "/api/user-profile", { bearer, body: { action: "ensure", userId: user.id, displayName: spec.displayName } });
            step("app: /api/user-profile ensure", ensured.status === 200, `HTTP ${ensured.status}`);

            const legal = await app("POST", "/api/legal/acceptances", {
                bearer,
                body: {
                    userId: user.id,
                    sessionUserId: user.id,
                    context: "signup",
                    accountType: spec.accountType,
                    displayName: spec.displayName,
                    acceptances: getSignupRequiredPolicyTypes(spec.accountType).map((policyType) => ({ policyType, policyVersion: LEGAL_POLICY_VERSION })),
                },
            });
            let activationStatus = legal.body?.activation?.status || "";
            step("app: /api/legal/acceptances (signup)", legal.status === 200, `HTTP ${legal.status}${legal.status === 200 ? "" : ` ${safeMessage(legal.body, legal.status)}`}`);
            if (activationStatus !== "activated") {
                const resumed = await app("POST", "/api/signup/resume-activation", { bearer, body: { userId: user.id, displayName: spec.displayName } });
                activationStatus = resumed.body?.status || `HTTP ${resumed.status}`;
            }
            step("app: signup activation", activationStatus === "activated", activationStatus);
        }

        const post = await app("GET", gatePath, { bearer });
        step("beta gate allows (GET /api/notifications)", post.status === 200, `HTTP ${post.status}`);
        result.checks = evaluateAccountState(spec, await readAccountRows(rest, user.id));
    } finally {
        const out = await auth("/auth/v1/logout?scope=global", { bearer });
        step("sign out (global)", out.status === 204 || out.status === 200, `HTTP ${out.status}`);
    }
    result.ok = result.steps.every((s) => s.ok) && result.checks.length > 0 && result.checks.every((c) => c.ok);
    return result;
}

export async function checkStagingServerIdentity(fetchImpl, appOrigin = STAGING_APP_ORIGIN) {
    try {
        const response = await fetchImpl(`${appOrigin}/api/launch/supabase-server-identity`);
        const body = await readJson(response);
        const ok = response.status === 200 && body.serverProjectRef === STAGING_SUPABASE_PROJECT_REF && body.mode === "preview-staging";
        return { ok, detail: `HTTP ${response.status} ref=${body.serverProjectRef || "none"} mode=${body.mode || "none"}` };
    } catch (error) {
        return { ok: false, detail: String(error?.message || error).slice(0, 120) };
    }
}

export function formatAccountResult(result) {
    const lines = [`${result.ok ? "PASS" : "FAIL"}  ${result.key.toLowerCase()} ${result.email} (${result.accountType}) action=${result.action}${result.userIdPrefix ? ` user=${result.userIdPrefix}…` : ""}`];
    for (const s of result.steps) lines.push(`      ${s.ok ? "ok  " : "FAIL"} ${s.name}${s.detail ? ` — ${s.detail}` : ""}`);
    for (const c of result.checks) lines.push(`      ${c.ok ? "ok  " : "FAIL"} ${c.name} — ${c.detail}`);
    return lines.join("\n");
}
