/**
 * Biometric environment-mismatch UX (10S.53). Mock native port; no network.
 * A foreign (other Supabase project) enrollment must never prompt, read, replay, overwrite,
 * or delete the stored session, and password sign-in must stay available.
 *
 * Run: node lib/biometric-session-mismatch-ux.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const jiti = require("jiti")(import.meta.url);
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const {
    configureBiometricNativePort,
    resetBiometricSessionRuntimeForTests,
    enrollBiometricSession,
    unlockBiometricSession,
    prepareBiometricColdStart,
    lockBiometricSession,
    restoreSessionAfterPasswordLogin,
    disableBiometricSession,
    isBiometricUnlockEnabled,
    isBiometricRuntimeLocked,
    isBiometricMemoryUnlocked,
    readBiometricEnrollmentScope,
} = jiti("./biometric-session/service.ts");
const { resolveBiometricGateView } = jiti("./biometric-session/gate-view.ts");
const { createMockBiometricNativePort } = jiti("./biometric-session/mock-native-port.ts");
const { BIOMETRIC_SESSION_STORAGE_KEY, BIOMETRIC_ENROLLMENT_STORAGE_KEY } = jiti("./biometric-session/constants.ts");
const { markSupabaseAuthStorageBiometricMode, createSupabaseAuthStorage } = jiti("./supabase-auth-storage.ts");

const PRODUCTION_REF = "aehuszoadgqtbkxsliyy";
const STAGING_REF = "jzlegcbotqfzevtczwhx";
const BROWSER_ENV_KEYS = [
    "NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY",
    "NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED",
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
];
const savedEnv = Object.fromEntries(BROWSER_ENV_KEYS.map((k) => [k, process.env[k]]));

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

function webStorage() {
    return {
        _m: new Map(),
        setItem(k, v) { this._m.set(k, String(v)); },
        getItem(k) { return this._m.get(k) ?? null; },
        removeItem(k) { this._m.delete(k); },
        key(i) { return [...this._m.keys()][i] ?? null; },
        get length() { return this._m.size; },
        clear() { this._m.clear(); },
    };
}

/** Mock port that records every prompt and secure-storage access. */
function instrumentedPort(options = {}, authenticateOverride) {
    const mock = createMockBiometricNativePort({ platform: "android", ...options });
    const log = { authenticate: 0, sessionReads: 0, writes: [], removes: [] };
    const port = {
        ...mock.port,
        async authenticate(...args) {
            log.authenticate += 1;
            return authenticateOverride ? authenticateOverride(...args) : mock.port.authenticate(...args);
        },
        async secureGet(key) {
            if (key === BIOMETRIC_SESSION_STORAGE_KEY) log.sessionReads += 1;
            return mock.port.secureGet(key);
        },
        async secureSet(key, value) {
            log.writes.push(key);
            return mock.port.secureSet(key, value);
        },
        async secureRemove(key) {
            log.removes.push(key);
            return mock.port.secureRemove(key);
        },
    };
    const resetLog = () => {
        log.authenticate = 0;
        log.sessionReads = 0;
        log.writes = [];
        log.removes = [];
    };
    return { port, state: mock.state, log, resetLog };
}

function fakeSupabase(session) {
    const calls = { setSession: 0, getSession: 0 };
    return {
        calls,
        auth: {
            async getSession() {
                calls.getSession += 1;
                return { data: { session }, error: null };
            },
            async setSession(tokens) {
                calls.setSession += 1;
                return { data: { session: { ...session, ...tokens } }, error: null };
            },
        },
    };
}

const productionSession = {
    access_token: "prod-access",
    refresh_token: "prod-refresh",
    expires_at: 9_999_999,
    token_type: "bearer",
    user: { id: "user-1" },
};
const stagingSession = { ...productionSession, access_token: "staging-access", refresh_token: "staging-refresh", user: { id: "staging-user" } };

/** Enrolls in `enrollEnv`, then simulates an app cold start under `runEnv` (fresh JS runtime, same secure storage). */
async function installWithEnrollment({ enrollEnv, enrollRef, session, runEnv, portOptions, authenticateOverride }) {
    enrollEnv();
    resetBiometricSessionRuntimeForTests();
    globalThis.window = { localStorage: webStorage(), sessionStorage: webStorage() };
    const harness = instrumentedPort(portOptions, authenticateOverride);
    configureBiometricNativePort(harness.port);
    const enrolled = await enrollBiometricSession(fakeSupabase(session), enrollRef);
    assert.equal(enrolled.ok, true, "fixture enrollment");
    runEnv();
    resetBiometricSessionRuntimeForTests();
    globalThis.window = { localStorage: webStorage(), sessionStorage: webStorage() };
    configureBiometricNativePort(harness.port);
    const snapshot = new Map(harness.state.secureStore);
    harness.resetLog();
    return { ...harness, snapshot };
}

function assertForeignRecordsUntouched(harness, label) {
    assert.equal(harness.log.sessionReads, 0, `${label}: stored session token never read`);
    assert.deepEqual(harness.log.writes, [], `${label}: nothing written to secure storage`);
    assert.deepEqual(harness.log.removes, [], `${label}: nothing deleted from secure storage`);
    assert.deepEqual(new Map(harness.state.secureStore), harness.snapshot, `${label}: enrollment and session byte-identical`);
}

try {
    // 1. Cold start on a staging build with a Production enrollment.
    {
        const h = await installWithEnrollment({
            enrollEnv: setProductionBrowserEnv, enrollRef: PRODUCTION_REF, session: productionSession, runEnv: setStagingBrowserEnv,
        });
        const stagingAuthKey = `sb-${STAGING_REF}-auth-token`;
        window.localStorage.setItem(stagingAuthKey, "{\"staging\":true}");

        const mode = await prepareBiometricColdStart();
        assert.equal(mode, "other_environment");
        assert.equal(isBiometricRuntimeLocked(), false, "this environment is not biometric-locked");
        assert.equal(isBiometricMemoryUnlocked(), true);
        assert.equal(window.localStorage.getItem(stagingAuthKey), "{\"staging\":true}", "this environment's own session is not stripped");
        assert.equal(await readBiometricEnrollmentScope(), "other_environment");
        assert.equal(await isBiometricUnlockEnabled(), false);

        // Supabase auth storage falls back to the normal (non-biometric) adapter for this environment.
        markSupabaseAuthStorageBiometricMode(await isBiometricUnlockEnabled());
        assert.equal(createSupabaseAuthStorage(), window.localStorage);

        // Gate shows the environment notice, not the biometric prompt.
        const gateInput = { scope: "other_environment", runtimeLocked: isBiometricRuntimeLocked(), isAuthenticated: false, otherEnvironmentDismissed: false };
        assert.equal(resolveBiometricGateView(gateInput), "other_environment");
        assert.equal(resolveBiometricGateView({ ...gateInput, otherEnvironmentDismissed: true }), "hidden", "password path dismisses the notice");
        assert.equal(resolveBiometricGateView({ ...gateInput, isAuthenticated: true }), "hidden");

        // 2. Password sign-in is available and does not touch the foreign enrollment.
        await restoreSessionAfterPasswordLogin(stagingSession);
        await new Promise((resolve) => setTimeout(resolve, 0));
        assert.equal(isBiometricRuntimeLocked(), false);

        // 3. No prompt and no replay if unlock is still attempted.
        const supabase = fakeSupabase(stagingSession);
        const unlock = await unlockBiometricSession(supabase);
        assert.equal(unlock.ok, false);
        assert.equal(unlock.code, "project_mismatch");
        assert.equal(h.log.authenticate, 0, "no fingerprint prompt");
        assert.equal(supabase.calls.setSession, 0, "no session replay");
        assert.doesNotMatch(JSON.stringify(unlock), /prod-(access|refresh)/);

        // Background lock is a no-op for a foreign enrollment.
        await lockBiometricSession();
        assert.equal(isBiometricRuntimeLocked(), false);

        // 4. Enabling here cannot overwrite the other environment's enrollment.
        const enroll = await enrollBiometricSession(fakeSupabase(stagingSession), STAGING_REF);
        assert.equal(enroll.ok, false);
        assert.equal(enroll.code, "project_mismatch");
        assert.equal(h.log.authenticate, 0, "enroll refused before prompting");

        assertForeignRecordsUntouched(h, "staging build / Production enrollment");
        assert.equal(JSON.parse(h.state.secureStore.get(BIOMETRIC_ENROLLMENT_STORAGE_KEY)).projectRef, PRODUCTION_REF);
    }

    // Reverse direction: Production build with a leftover staging enrollment.
    {
        const h = await installWithEnrollment({
            enrollEnv: setStagingBrowserEnv, enrollRef: STAGING_REF, session: stagingSession, runEnv: setProductionBrowserEnv,
        });
        assert.equal(await prepareBiometricColdStart(), "other_environment");
        const supabase = fakeSupabase(productionSession);
        assert.equal((await unlockBiometricSession(supabase)).code, "project_mismatch");
        assert.equal(supabase.calls.setSession, 0);
        assert.equal(h.log.authenticate, 0);
        await restoreSessionAfterPasswordLogin(productionSession);
        await new Promise((resolve) => setTimeout(resolve, 0));
        assertForeignRecordsUntouched(h, "Production build / staging enrollment");
    }

    // 5. Normal matching-environment unlock is unchanged.
    {
        const h = await installWithEnrollment({
            enrollEnv: setProductionBrowserEnv, enrollRef: PRODUCTION_REF, session: productionSession, runEnv: setProductionBrowserEnv,
        });
        window.localStorage.setItem(`sb-${PRODUCTION_REF}-auth-token`, "leak");
        assert.equal(await prepareBiometricColdStart(), "locked");
        assert.equal(isBiometricRuntimeLocked(), true);
        assert.equal(window.localStorage.getItem(`sb-${PRODUCTION_REF}-auth-token`), null, "plaintext still stripped when locked");
        markSupabaseAuthStorageBiometricMode(await isBiometricUnlockEnabled());
        assert.notEqual(createSupabaseAuthStorage(), window.localStorage, "biometric-gated storage for the active enrollment");
        assert.equal(
            resolveBiometricGateView({ scope: await readBiometricEnrollmentScope(), runtimeLocked: true, isAuthenticated: false, otherEnvironmentDismissed: true }),
            "unlock",
        );
        const supabase = fakeSupabase(productionSession);
        const unlock = await unlockBiometricSession(supabase);
        assert.equal(unlock.ok, true);
        assert.equal(h.log.authenticate, 1);
        assert.equal(h.log.sessionReads, 1);
        assert.equal(supabase.calls.setSession, 1);
        assert.equal(isBiometricRuntimeLocked(), false);

        // Re-enrolling the same environment is still allowed.
        assert.equal((await enrollBiometricSession(fakeSupabase(productionSession), PRODUCTION_REF)).ok, true);
    }

    // 6. Cancellation: no token read, no replay, enrollment kept, still locked.
    {
        const h = await installWithEnrollment({
            enrollEnv: setProductionBrowserEnv, enrollRef: PRODUCTION_REF, session: productionSession, runEnv: setProductionBrowserEnv,
        });
        await prepareBiometricColdStart();
        h.state.authenticateCancelled = true;
        const supabase = fakeSupabase(productionSession);
        const result = await unlockBiometricSession(supabase);
        assert.equal(result.ok, false);
        assert.equal(result.cancelled, true);
        assert.equal(h.log.authenticate, 1);
        assert.equal(supabase.calls.setSession, 0);
        assertForeignRecordsUntouched(h, "cancelled unlock");
        assert.equal(isBiometricRuntimeLocked(), true);
        assert.equal(resolveBiometricGateView({ scope: "active", runtimeLocked: true, isAuthenticated: false, otherEnvironmentDismissed: false }), "unlock");
    }

    // 7. Lockout: native code and message pass through, not treated as cancel, enrollment kept.
    {
        const h = await installWithEnrollment({
            enrollEnv: setProductionBrowserEnv, enrollRef: PRODUCTION_REF, session: productionSession, runEnv: setProductionBrowserEnv,
        });
        let lockedOut = false;
        h.port.authenticate = async () => {
            h.log.authenticate += 1;
            return lockedOut ? { ok: false, code: "biometryLockout", message: "Too many attempts. Try again later." } : { ok: true };
        };
        await prepareBiometricColdStart();
        lockedOut = true;
        const supabase = fakeSupabase(productionSession);
        const result = await unlockBiometricSession(supabase);
        assert.equal(result.ok, false);
        assert.equal(result.code, "biometryLockout");
        assert.equal(result.message, "Too many attempts. Try again later.");
        assert.notEqual(result.cancelled, true);
        assert.equal(supabase.calls.setSession, 0);
        assertForeignRecordsUntouched(h, "lockout");
        assert.equal(isBiometricRuntimeLocked(), true);
    }

    // Matching-environment "Use password instead" still disables (existing behavior).
    {
        const h = await installWithEnrollment({
            enrollEnv: setProductionBrowserEnv, enrollRef: PRODUCTION_REF, session: productionSession, runEnv: setProductionBrowserEnv,
        });
        await prepareBiometricColdStart();
        await disableBiometricSession();
        assert.equal(await readBiometricEnrollmentScope(), "none");
        assert.equal(h.state.secureStore.size, 0);
    }

    // Gate and settings panel wiring.
    {
        const gate = readFileSync(join(repoRoot, "components/biometric/biometric-unlock-gate.tsx"), "utf8");
        const continueHandler = gate.match(/const handleContinueWithPassword = useCallback\(\(\) => \{([\s\S]*?)\n {4}\}, \[\]\);/);
        assert.ok(continueHandler, "mismatch password handler present");
        assert.doesNotMatch(continueHandler[1], /disableBiometricSession|unlockBiometricSession|secure|setSession/, "mismatch path never touches credentials");
        assert.match(gate, /result\.code === "project_mismatch"[\s\S]*?setView\("other_environment"\)/);
        assert.match(gate, /view === "other_environment" \?[\s\S]*?Sign in with password[\s\S]*?onClick=\{handleContinueWithPassword\}|onClick=\{handleContinueWithPassword\}[\s\S]*?Sign in with password/);
        assert.match(gate, /different Music Data Base\s+environment/);
        assert.match(gate, /readBiometricEnrollmentScope\(\)/);

        const panel = readFileSync(join(repoRoot, "components/biometric/biometric-session-settings-panel.tsx"), "utf8");
        assert.match(panel, /setEnabled\(scope === "active"\)/);
        assert.match(panel, /!enabled && !otherEnvironment && canOffer/, "no enable button over a foreign enrollment");
        assert.match(panel, /\{enabled \? \(/, "disable button only for the active enrollment");
    }
}
finally {
    for (const [k, v] of Object.entries(savedEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
    }
}

console.log("biometric-session-mismatch-ux.test.mjs PASS");
