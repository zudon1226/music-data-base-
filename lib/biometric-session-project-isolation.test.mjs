/**
 * Biometric session project isolation (10S.52): stored tokens are never replayed against a
 * Supabase project other than the one they were enrolled for. Mock native port; no network.
 *
 * Run: node lib/biometric-session-project-isolation.test.mjs
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const jiti = require("jiti")(import.meta.url);

const {
    configureBiometricNativePort,
    resetBiometricSessionRuntimeForTests,
    enrollBiometricSession,
    unlockBiometricSession,
    prepareBiometricColdStart,
    restoreSessionAfterPasswordLogin,
    isBiometricUnlockEnabled,
    readBiometricEnrollmentScope,
} = jiti("./biometric-session/service.ts");
const { createMockBiometricNativePort } = jiti("./biometric-session/mock-native-port.ts");
const { BIOMETRIC_SESSION_STORAGE_KEY, BIOMETRIC_ENROLLMENT_STORAGE_KEY } = jiti("./biometric-session/constants.ts");

const PRODUCTION_REF = "aehuszoadgqtbkxsliyy";
const STAGING_REF = "jzlegcbotqfzevtczwhx";
const BROWSER_ENV_KEYS = [
    "NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY",
    "NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
];
const savedEnv = Object.fromEntries(BROWSER_ENV_KEYS.map((k) => [k, process.env[k]]));

/** Unsigned, non-functional JWT-shaped value carrying only a project ref claim. */
function fakeAnonJwt(ref) {
    const part = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
    return `${part({ alg: "HS256", typ: "JWT" })}.${part({ ref, role: "anon" })}.test-signature`;
}

function setProductionBrowserEnv() {
    for (const k of BROWSER_ENV_KEYS) delete process.env[k];
}

function setStagingBrowserEnv() {
    process.env.NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY = "preview-staging";
    process.env.NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED = "1";
    process.env.NEXT_PUBLIC_SUPABASE_URL = `https://${STAGING_REF}.supabase.co`;
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = fakeAnonJwt(STAGING_REF);
}

function fakeSupabase(session) {
    const calls = { setSession: [] };
    return {
        calls,
        auth: {
            async getSession() {
                return { data: { session }, error: null };
            },
            async setSession(tokens) {
                calls.setSession.push(tokens);
                return {
                    data: { session: { ...session, access_token: tokens.access_token, refresh_token: tokens.refresh_token } },
                    error: null,
                };
            },
        },
    };
}

function countingPort() {
    const mock = createMockBiometricNativePort({ platform: "android" });
    const counts = { authenticate: 0 };
    const port = {
        ...mock.port,
        async authenticate(...args) {
            counts.authenticate += 1;
            return mock.port.authenticate(...args);
        },
    };
    return { port, state: mock.state, counts };
}

function reset() {
    resetBiometricSessionRuntimeForTests();
    const store = () => ({
        _m: new Map(),
        setItem(k, v) { this._m.set(k, v); },
        getItem(k) { return this._m.get(k) ?? null; },
        removeItem(k) { this._m.delete(k); },
        key(i) { return [...this._m.keys()][i] ?? null; },
        get length() { return this._m.size; },
        clear() { this._m.clear(); },
    });
    globalThis.window = { localStorage: store(), sessionStorage: store() };
}

const productionSession = {
    access_token: "prod-access",
    refresh_token: "prod-refresh",
    expires_at: 9_999_999,
    token_type: "bearer",
    user: { id: "user-1" },
};
const stagingSession = { ...productionSession, access_token: "staging-access", refresh_token: "staging-refresh" };

async function enrollFor(ref, session, buildSetup) {
    buildSetup();
    reset();
    const harness = countingPort();
    configureBiometricNativePort(harness.port);
    const enrolled = await enrollBiometricSession(fakeSupabase(session), ref);
    assert.equal(enrolled.ok, true);
    return harness;
}

try {
    // Production build, Production enrollment: unchanged behavior (prompt, setSession, unlock).
    {
        const harness = await enrollFor(PRODUCTION_REF, productionSession, setProductionBrowserEnv);
        const supabase = fakeSupabase(productionSession);
        await prepareBiometricColdStart();
        const result = await unlockBiometricSession(supabase);
        assert.equal(result.ok, true);
        assert.equal(supabase.calls.setSession.length, 1);
        assert.equal(supabase.calls.setSession[0].refresh_token, "prod-refresh");
        assert.equal(harness.counts.authenticate, 2);
    }

    // Production enrollment, staging build: refused before prompting; Production tokens never sent.
    {
        const harness = await enrollFor(PRODUCTION_REF, productionSession, setProductionBrowserEnv);
        setStagingBrowserEnv();
        const supabase = fakeSupabase(stagingSession);
        await prepareBiometricColdStart();
        const result = await unlockBiometricSession(supabase);
        assert.equal(result.ok, false);
        assert.equal(result.code, "project_mismatch");
        assert.equal(supabase.calls.setSession.length, 0, "no token replay against staging");
        assert.equal(harness.counts.authenticate, 1, "no biometric prompt for a foreign enrollment");
        assert.doesNotMatch(JSON.stringify(result), /prod-(access|refresh)/);
        assert.ok(harness.state.secureStore.has(BIOMETRIC_ENROLLMENT_STORAGE_KEY), "enrollment preserved");
        assert.match(harness.state.secureStore.get(BIOMETRIC_SESSION_STORAGE_KEY), /prod-refresh/);
        assert.equal(await isBiometricUnlockEnabled(), false, "foreign enrollment is not enabled for this environment");
        assert.equal(await readBiometricEnrollmentScope(), "other_environment");
    }

    // Staging enrollment, Production build: refused; staging tokens never sent to Production.
    {
        const harness = await enrollFor(STAGING_REF, stagingSession, setStagingBrowserEnv);
        setProductionBrowserEnv();
        const supabase = fakeSupabase(productionSession);
        await prepareBiometricColdStart();
        const result = await unlockBiometricSession(supabase);
        assert.equal(result.code, "project_mismatch");
        assert.equal(supabase.calls.setSession.length, 0);
        assert.equal(harness.counts.authenticate, 1);
    }

    // Staging build, staging enrollment: unlock works.
    {
        await enrollFor(STAGING_REF, stagingSession, setStagingBrowserEnv);
        const supabase = fakeSupabase(stagingSession);
        await prepareBiometricColdStart();
        const result = await unlockBiometricSession(supabase);
        assert.equal(result.ok, true);
        assert.equal(supabase.calls.setSession[0].refresh_token, "staging-refresh");
    }

    // Password login on a staging build never overwrites a Production enrollment's stored session.
    {
        const harness = await enrollFor(PRODUCTION_REF, productionSession, setProductionBrowserEnv);
        setStagingBrowserEnv();
        await restoreSessionAfterPasswordLogin(stagingSession);
        await new Promise((resolve) => setTimeout(resolve, 0));
        const stored = harness.state.secureStore.get(BIOMETRIC_SESSION_STORAGE_KEY);
        assert.match(stored, /prod-refresh/);
        assert.doesNotMatch(stored, /staging-/);
    }

    // Password login on the matching build still refreshes the stored session (unchanged).
    {
        const harness = await enrollFor(PRODUCTION_REF, productionSession, setProductionBrowserEnv);
        await restoreSessionAfterPasswordLogin({ ...productionSession, refresh_token: "prod-refresh-2" });
        await new Promise((resolve) => setTimeout(resolve, 0));
        assert.match(harness.state.secureStore.get(BIOMETRIC_SESSION_STORAGE_KEY), /prod-refresh-2/);
    }

    // Unresolvable active project: the new check does not block (prior behavior holds). The
    // pre-existing auth storage-key lookup still throws for an invalid build identity.
    {
        await enrollFor(PRODUCTION_REF, productionSession, setProductionBrowserEnv);
        process.env.NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY = "unsupported-identity";
        const supabase = fakeSupabase(productionSession);
        await prepareBiometricColdStart();
        await assert.rejects(() => unlockBiometricSession(supabase), /Unsupported NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY/);
        assert.equal(supabase.calls.setSession.length, 1, "check fell through to the existing unlock path");
    }
}
finally {
    for (const [k, v] of Object.entries(savedEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
    }
}

console.log("biometric-session-project-isolation.test.mjs PASS");
