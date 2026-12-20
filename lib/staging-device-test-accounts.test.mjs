/**
 * Offline tests for staging device-test account provisioning (10S.58).
 * Uses a fake staging backend; no network access.
 *
 *   node lib/staging-device-test-accounts.test.mjs
 */
import assert from "node:assert/strict";

import { LEGAL_POLICY_VERSION } from "./legal-signup-validation.mjs";
import {
    ACCOUNT_SPECS,
    STAGING_APP_ORIGIN,
    STAGING_DEVICE_TEST_MARKER,
    STAGING_SUPABASE_ORIGIN,
    createGuardedFetch,
    evaluateAccountState,
    formatAccountResult,
    formatCredentialsText,
    generateTypeablePassword,
    parseCredentialsText,
    provisionAccount,
    resolveStagingTarget,
} from "./staging-device-test-accounts.mjs";

const STAGING = "jzlegcbotqfzevtczwhx";
const PROD = "aehuszoadgqtbkxsliyy";
const LISTENER = ACCOUNT_SPECS.find((s) => s.key === "LISTENER");
const CREATOR = ACCOUNT_SPECS.find((s) => s.key === "CREATOR");
const TARGET = { ok: true, supabaseUrl: STAGING_SUPABASE_ORIGIN, anonKey: "ANON-KEY-SECRET", serviceKey: "SERVICE-KEY-SECRET" };
let failures = 0;

async function test(name, fn) {
    try {
        await fn();
        console.log(`PASS  ${name}`);
    } catch (error) {
        failures += 1;
        console.log(`FAIL  ${name}\n      ${error.message}`);
    }
}

function fakeJwt(ref, role) {
    const part = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
    return `${part({ alg: "HS256", typ: "JWT" })}.${part({ ref, role })}.sig`;
}

function stagingEnv(overrides = {}) {
    return {
        MDB_LOCAL_SUPABASE_STAGING: "1",
        MDB_PREVIEW_SUPABASE_ENABLED: "1",
        NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED: "1",
        NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY: "preview-staging",
        NEXT_PUBLIC_SUPABASE_URL: `https://${STAGING}.supabase.co`,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: fakeJwt(STAGING, "anon"),
        SUPABASE_SERVICE_ROLE_KEY: fakeJwt(STAGING, "service_role"),
        ...overrides,
    };
}

function sequence(values) {
    let i = 0;
    return () => values[i++ % values.length];
}

// ---------- fake staging backend modelled on the app's activation rules ----------

function createFakeStaging({ users = [], legalStatus = 200 } = {}) {
    const state = { users: new Map(users.map((u) => [u.email, { ...u }])), profiles: new Map(), members: new Map(), roles: new Map(), legal: new Map(), sessions: new Map() };
    const calls = [];
    let nextId = 1;
    const json = (status, body) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    const userByToken = (headers) => state.sessions.get(String(headers?.Authorization || "").replace(/^Bearer /, ""));
    const hasAccess = (id) => state.profiles.has(id) && state.members.get(id)?.approval_status === "approved";
    const publicUser = (user) => {
        const copy = { ...user };
        delete copy.password;
        return copy;
    };

    function activate(id, accountType, displayName) {
        state.profiles.set(id, { account_type: accountType === "listener" ? "listener" : accountType, is_admin: false });
        state.members.set(id, { approval_status: "approved", invite_id: null, social_link: `mdb_signup_account_type=${accountType}`, display_name: displayName });
        state.roles.set(id, accountType === "listener" ? [] : [{ role: accountType, status: "active" }]);
    }

    async function fetchImpl(input, init = {}) {
        const url = new URL(String(input));
        const method = init.method || "GET";
        const body = init.body ? JSON.parse(init.body) : undefined;
        calls.push({ method, origin: url.origin, path: url.pathname, search: url.search, body });
        const key = `${method} ${url.origin === STAGING_SUPABASE_ORIGIN ? "SB" : "APP"} ${url.pathname}`;
        switch (key) {
            case "GET SB /auth/v1/admin/users":
                return json(200, { users: [...state.users.values()].map(publicUser) });
            case "POST SB /auth/v1/admin/users": {
                const user = { id: `0000000${nextId++}-aaaa-bbbb-cccc-dddddddddddd`, email: body.email, password: body.password, app_metadata: body.app_metadata, user_metadata: body.user_metadata, email_confirmed_at: body.email_confirm ? "now" : null };
                state.users.set(body.email, user);
                return json(200, publicUser(user));
            }
            case "POST SB /auth/v1/token": {
                const user = state.users.get(body.email);
                if (!user || user.password !== body.password) return json(400, { error_code: "invalid_credentials", msg: "Invalid login credentials" });
                const token = `eyJ.access.${user.id}`;
                state.sessions.set(token, user);
                return json(200, { access_token: token, refresh_token: "refresh-SECRET", user: { id: user.id } });
            }
            case "POST SB /auth/v1/logout":
                state.sessions.delete(String(init.headers?.Authorization || "").replace(/^Bearer /, ""));
                return json(204);
            case "GET APP /api/notifications": {
                const user = userByToken(init.headers);
                if (!user || url.searchParams.get("userId") !== user.id) return json(401, { error: "auth" });
                return hasAccess(user.id) ? json(200, { notifications: [] }) : json(403, { error: "waitlist", foundingAccessDenied: true });
            }
            case "POST APP /api/user-profile":
                return userByToken(init.headers) ? json(200, { ok: true }) : json(401, {});
            case "POST APP /api/legal/acceptances": {
                const user = userByToken(init.headers);
                if (!user) return json(401, {});
                if (legalStatus !== 200) return json(legalStatus, { error: "legal store unavailable" });
                state.legal.set(user.id, body.acceptances.map((a) => ({ policy_type: a.policyType, policy_version: a.policyVersion })));
                if (user.email_confirmed_at) activate(user.id, body.accountType, body.displayName);
                return json(200, { ok: true, activation: { status: user.email_confirmed_at ? "activated" : "needs_email_confirmation" } });
            }
            case "POST APP /api/signup/resume-activation":
                return json(200, { ok: true, status: "needs_legal" });
            default:
                break;
        }
        if (method === "PUT" && url.pathname.startsWith("/auth/v1/admin/users/")) {
            const id = url.pathname.split("/").pop();
            const user = [...state.users.values()].find((u) => u.id === id);
            if (!user) return json(404, {});
            user.password = body.password;
            return json(200, { id });
        }
        if (method === "GET" && url.pathname.startsWith("/rest/v1/")) {
            const table = url.pathname.split("/").pop();
            const id = (url.searchParams.get("id") || url.searchParams.get("user_id") || "").replace(/^eq\./, "");
            const rows = { profiles: state.profiles, founding_members: state.members, user_roles: state.roles, legal_acceptances: state.legal }[table];
            const value = rows?.get(id);
            return json(200, value === undefined ? [] : Array.isArray(value) ? value : [value]);
        }
        return json(404, { error: `unhandled ${key}` });
    }
    return { fetchImpl, calls, state, activate };
}

const writes = (calls) => calls.filter((c) => c.method !== "GET" && !(c.path === "/auth/v1/token") && !(c.path === "/auth/v1/logout"));

// ---------- pure helpers ----------

await test("guarded fetch allows only staging Supabase and the loopback staging server", async () => {
    const seen = [];
    const guarded = createGuardedFetch(async (url) => {
        seen.push(String(url));
        return new Response("{}");
    }, [STAGING_SUPABASE_ORIGIN, STAGING_APP_ORIGIN]);
    await guarded(`${STAGING_SUPABASE_ORIGIN}/auth/v1/health`);
    await guarded(new URL(`${STAGING_APP_ORIGIN}/api/launch/supabase-server-identity`));
    for (const url of [`https://${PROD}.supabase.co/rest/v1/x`, "https://www.digitalmusicdatabase.com/", "http://localhost:3010/", "http://127.0.0.1:3011/", `http://${STAGING}.supabase.co/`, "https://api.stripe.com/", "nonsense"]) {
        await assert.rejects(guarded(url), /NETWORK_BLOCKED/, url);
    }
    assert.equal(seen.length, 2);
});

await test("staging target requires the 10S.52 staging env rules", () => {
    const good = resolveStagingTarget(stagingEnv());
    assert.equal(good.ok, true);
    assert.equal(good.supabaseUrl, STAGING_SUPABASE_ORIGIN);
    assert.equal(resolveStagingTarget(stagingEnv({ NEXT_PUBLIC_SUPABASE_URL: `https://${PROD}.supabase.co` })).ok, false);
    assert.equal(resolveStagingTarget(stagingEnv({ SUPABASE_SERVICE_ROLE_KEY: fakeJwt(PROD, "service_role") })).ok, false);
    assert.equal(resolveStagingTarget(stagingEnv({ SUPABASE_SERVICE_ROLE_KEY: fakeJwt(STAGING, "anon") })).ok, false);
    assert.equal(resolveStagingTarget(stagingEnv({ NEXT_PUBLIC_PUBLIC_BETA_PAID_SALES_CHECKOUT_LOCKED: "false" })).ok, false);
    const rejected = resolveStagingTarget(stagingEnv({ NEXT_PUBLIC_SUPABASE_URL: `https://${PROD}.supabase.co` }));
    assert.doesNotMatch(rejected.issues.join(" "), /eyJ/);
});

await test("passwords are phone-typeable with 80 bits of randomness", () => {
    const pattern = /^Mdb-[a-km-np-z2-9]{4}-[a-km-np-z2-9]{4}-[a-km-np-z2-9]{4}-[a-km-np-z2-9]{4}-\d$/;
    for (let i = 0; i < 200; i += 1) assert.match(generateTypeablePassword(), pattern);
    assert.equal(generateTypeablePassword(sequence([0])), "Mdb-aaaa-aaaa-aaaa-aaaa-0");
    assert.notEqual(generateTypeablePassword(), generateTypeablePassword());
});

await test("credentials file round-trips and carries a staging-only warning", () => {
    const text = formatCredentialsText({ LISTENER: { email: LISTENER.email, password: "Mdb-aaaa-bbbb-cccc-dddd-1" }, CREATOR: { email: CREATOR.email, password: "Mdb-eeee-ffff-gggg-hhhh-2" } });
    assert.match(text, /Never use on Production/);
    assert.match(text, new RegExp(STAGING));
    const parsed = parseCredentialsText(text);
    assert.deepEqual(Object.keys(parsed).sort(), [
        "MDB_STAGING_DEVICE_CREATOR_EMAIL",
        "MDB_STAGING_DEVICE_CREATOR_PASSWORD",
        "MDB_STAGING_DEVICE_LISTENER_EMAIL",
        "MDB_STAGING_DEVICE_LISTENER_PASSWORD",
    ]);
    assert.equal(parsed.MDB_STAGING_DEVICE_LISTENER_PASSWORD, "Mdb-aaaa-bbbb-cccc-dddd-1");
});

await test("account state evaluation matches the app's activation rows", () => {
    const legal = (types, version = LEGAL_POLICY_VERSION) => types.map((t) => ({ policy_type: t, policy_version: version }));
    const listenerRows = { profile: { account_type: "listener", is_admin: false }, member: { approval_status: "approved", invite_id: null, social_link: "mdb_signup_account_type=listener" }, roles: [], legal: legal(["terms", "privacy"]) };
    assert.ok(evaluateAccountState(LISTENER, listenerRows).every((c) => c.ok));
    const creatorRows = { profile: { account_type: "artist", is_admin: false }, member: { approval_status: "approved", invite_id: null, social_link: "mdb_signup_account_type=artist" }, roles: [{ role: "artist", status: "active" }], legal: legal(["terms", "privacy", "creator_upload"]) };
    assert.ok(evaluateAccountState(CREATOR, creatorRows).every((c) => c.ok));
    const failing = (spec, rows) => evaluateAccountState(spec, rows).filter((c) => !c.ok).map((c) => c.name);
    assert.deepEqual(failing(LISTENER, { ...listenerRows, profile: { account_type: "listener", is_admin: true } }), ["profiles.is_admin false"]);
    assert.deepEqual(failing(LISTENER, { ...listenerRows, member: { ...listenerRows.member, invite_id: "inv" } }), ["founding_members not invite-based"]);
    assert.deepEqual(failing(LISTENER, { ...listenerRows, legal: legal(["terms", "privacy"], "2025-01-01") }), [`legal acceptances ${LEGAL_POLICY_VERSION}`]);
    assert.deepEqual(failing(CREATOR, { ...creatorRows, roles: [{ role: "founding_artist", status: "active" }] }), ["active user_roles"]);
    assert.deepEqual(failing(CREATOR, { ...creatorRows, legal: legal(["terms", "privacy"]) }), [`legal acceptances ${LEGAL_POLICY_VERSION}`]);
    assert.ok(failing(LISTENER, { profile: null, member: null, roles: [], legal: [] }).includes("profiles row"));
});

// ---------- provisioning flows ----------

function assertNoSecrets(text) {
    assert.doesNotMatch(text, /Mdb-[a-z2-9]{4}-|ANON-KEY-SECRET|SERVICE-KEY-SECRET|refresh-SECRET|eyJ\.access/);
}

await test("new listener: confirmed user, real activation path, gate 403 then 200, signed out", async () => {
    const fake = createFakeStaging();
    const result = await provisionAccount(LISTENER, { fetchImpl: fake.fetchImpl, target: TARGET, generatePassword: () => "Mdb-test-pass-word-list-1" });
    assert.equal(result.ok, true, formatAccountResult(result));
    assert.equal(result.action, "created");
    assert.equal(result.password, "Mdb-test-pass-word-list-1");
    const create = fake.calls.find((c) => c.method === "POST" && c.path === "/auth/v1/admin/users");
    assert.equal(create.body.email_confirm, true);
    assert.equal(create.body.app_metadata.mdb_device_test, STAGING_DEVICE_TEST_MARKER);
    assert.deepEqual(create.body.user_metadata, { displayName: LISTENER.displayName, role: "listener", requestedAccountType: "listener", pendingInviteCode: "" });
    const appCalls = fake.calls.filter((c) => c.origin === STAGING_APP_ORIGIN).map((c) => `${c.method} ${c.path}`);
    assert.deepEqual(appCalls, ["GET /api/notifications", "POST /api/user-profile", "POST /api/legal/acceptances", "GET /api/notifications"]);
    const legal = fake.calls.find((c) => c.path === "/api/legal/acceptances").body;
    assert.equal(legal.context, "signup");
    assert.deepEqual(legal.acceptances, [{ policyType: "terms", policyVersion: LEGAL_POLICY_VERSION }, { policyType: "privacy", policyVersion: LEGAL_POLICY_VERSION }]);
    assert.equal(legal.refreshToken, undefined, "refresh token never sent to the app");
    assert.ok(result.steps.find((s) => s.name === "beta gate denies before activation").ok);
    assert.equal(fake.calls.at(-1).path, "/auth/v1/logout");
    assert.equal(fake.state.sessions.size, 0);
    assertNoSecrets(formatAccountResult(result));
});

await test("new creator: artist profile, active artist role, creator_upload accepted", async () => {
    const fake = createFakeStaging();
    const result = await provisionAccount(CREATOR, { fetchImpl: fake.fetchImpl, target: TARGET });
    assert.equal(result.ok, true, formatAccountResult(result));
    const legal = fake.calls.find((c) => c.path === "/api/legal/acceptances").body;
    assert.deepEqual(legal.acceptances.map((a) => a.policyType), ["terms", "privacy", "creator_upload"]);
    assert.equal(legal.accountType, "artist");
    assertNoSecrets(formatAccountResult(result));
});

await test("an existing account without the device-test marker is refused untouched", async () => {
    const fake = createFakeStaging({ users: [{ id: "real-user-id", email: LISTENER.email, password: "x", app_metadata: { provider: "email" } }] });
    const result = await provisionAccount(LISTENER, { fetchImpl: fake.fetchImpl, target: TARGET });
    assert.equal(result.ok, false);
    assert.equal(result.action, "refused");
    assert.deepEqual(writes(fake.calls), []);
    assert.ok(!fake.calls.some((c) => c.path === "/auth/v1/token" || c.origin === STAGING_APP_ORIGIN));
});

await test("an activated device-test account with valid stored credentials is reused read-only", async () => {
    const fake = createFakeStaging({ users: [{ id: "11111111-aaaa", email: LISTENER.email, password: "Mdb-good-pass-word-xxxx-1", app_metadata: { mdb_device_test: STAGING_DEVICE_TEST_MARKER }, email_confirmed_at: "now" }] });
    fake.activate("11111111-aaaa", "listener", LISTENER.displayName);
    fake.state.legal.set("11111111-aaaa", [{ policy_type: "terms", policy_version: LEGAL_POLICY_VERSION }, { policy_type: "privacy", policy_version: LEGAL_POLICY_VERSION }]);
    const result = await provisionAccount(LISTENER, { fetchImpl: fake.fetchImpl, target: TARGET, storedPassword: "Mdb-good-pass-word-xxxx-1" });
    assert.equal(result.ok, true, formatAccountResult(result));
    assert.equal(result.action, "reused");
    assert.deepEqual(writes(fake.calls), []);
    assert.deepEqual(fake.calls.filter((c) => c.origin === STAGING_APP_ORIGIN).map((c) => c.path), ["/api/notifications"]);
});

await test("stale stored credentials rotate the device-test account password only", async () => {
    const fake = createFakeStaging({ users: [{ id: "22222222-aaaa", email: CREATOR.email, password: "Mdb-old", app_metadata: { mdb_device_test: STAGING_DEVICE_TEST_MARKER }, email_confirmed_at: "now" }] });
    const result = await provisionAccount(CREATOR, { fetchImpl: fake.fetchImpl, target: TARGET, storedPassword: "Mdb-wrong", generatePassword: () => "Mdb-new-pass-word-abcd-3" });
    assert.equal(result.ok, true, formatAccountResult(result));
    assert.equal(result.action, "rotated");
    assert.equal(result.password, "Mdb-new-pass-word-abcd-3");
    assert.equal(fake.calls.filter((c) => c.method === "PUT").length, 1);
});

await test("check-only never creates, rotates, or activates", async () => {
    const missing = createFakeStaging();
    const r1 = await provisionAccount(LISTENER, { fetchImpl: missing.fetchImpl, target: TARGET, checkOnly: true });
    assert.equal(r1.action, "missing");
    assert.equal(r1.ok, false);
    assert.deepEqual(writes(missing.calls), []);

    const stale = createFakeStaging({ users: [{ id: "33333333-aaaa", email: LISTENER.email, password: "Mdb-real", app_metadata: { mdb_device_test: STAGING_DEVICE_TEST_MARKER } }] });
    const r2 = await provisionAccount(LISTENER, { fetchImpl: stale.fetchImpl, target: TARGET, checkOnly: true, storedPassword: "Mdb-wrong" });
    assert.equal(r2.ok, false);
    assert.deepEqual(writes(stale.calls), []);

    const inactive = createFakeStaging({ users: [{ id: "44444444-aaaa", email: LISTENER.email, password: "Mdb-real", app_metadata: { mdb_device_test: STAGING_DEVICE_TEST_MARKER }, email_confirmed_at: "now" }] });
    const r3 = await provisionAccount(LISTENER, { fetchImpl: inactive.fetchImpl, target: TARGET, checkOnly: true, storedPassword: "Mdb-real" });
    assert.equal(r3.ok, false);
    assert.ok(!inactive.calls.some((c) => c.origin === STAGING_APP_ORIGIN && c.method === "POST"));
    assert.equal(inactive.calls.at(-1).path, "/auth/v1/logout");
});

await test("activation failure fails the account and still signs out", async () => {
    const fake = createFakeStaging({ legalStatus: 500 });
    const result = await provisionAccount(LISTENER, { fetchImpl: fake.fetchImpl, target: TARGET });
    assert.equal(result.ok, false);
    assert.ok(result.steps.some((s) => s.name === "app: signup activation" && !s.ok));
    assert.ok(result.steps.some((s) => s.name === "beta gate allows (GET /api/notifications)" && !s.ok));
    assert.equal(fake.calls.at(-1).path, "/auth/v1/logout");
    assertNoSecrets(formatAccountResult(result));
});

if (failures) {
    console.log(`\nstaging-device-test-accounts.test.mjs FAILED (${failures})`);
    process.exit(1);
}
console.log("\nstaging-device-test-accounts.test.mjs PASS");
