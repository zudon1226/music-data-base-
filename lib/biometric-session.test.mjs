import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const jiti = require("jiti")(import.meta.url);

const {
    configureBiometricNativePort,
    resetBiometricSessionRuntimeForTests,
    enrollBiometricSession,
    unlockBiometricSession,
    disableBiometricSession,
    isBiometricUnlockEnabled,
    prepareBiometricColdStart,
    isBiometricRuntimeLocked,
    stripPlaintextSupabaseAuthFromWebStorage,
    setBiometricProtectedMode,
} = jiti("./biometric-session/service.ts");
const { createMockBiometricNativePort } = jiti("./biometric-session/mock-native-port.ts");
const { markSupabaseAuthStorageBiometricMode } = jiti("./supabase-auth-storage.ts");

function fakeSupabase(session) {
    let current = session;
    return {
        auth: {
            async getSession() {
                return { data: { session: current }, error: null };
            },
            async setSession(tokens) {
                if (tokens.refresh_token === "revoked") {
                    return { data: { session: null }, error: { message: "revoked" } };
                }
                current = {
                    access_token: tokens.access_token,
                    refresh_token: tokens.refresh_token,
                    expires_at: 9_999_999,
                    token_type: "bearer",
                    user: { id: "user-1" },
                };
                return { data: { session: current }, error: null };
            },
        },
    };
}

const baseSession = {
    access_token: "access-token",
    refresh_token: "refresh-token",
    expires_at: 9_999_999,
    token_type: "bearer",
    user: { id: "user-1", email: "user@example.com" },
};

function reset() {
    resetBiometricSessionRuntimeForTests();
    configureBiometricNativePort(null);
    markSupabaseAuthStorageBiometricMode(false);
    globalThis.window = {
        localStorage: {
            _m: new Map(),
            setItem(k, v) { this._m.set(k, v); },
            getItem(k) { return this._m.get(k) ?? null; },
            removeItem(k) { this._m.delete(k); },
            key(i) { return [...this._m.keys()][i] ?? null; },
            get length() { return this._m.size; },
            clear() { this._m.clear(); },
        },
        sessionStorage: {
            _m: new Map(),
            setItem() {},
            getItem() { return null; },
            removeItem() {},
            key() { return null; },
            get length() { return 0; },
            clear() {},
        },
    };
}

reset();
const { port } = createMockBiometricNativePort({ platform: "ios" });
configureBiometricNativePort(port);

console.log("enroll requires authentication");
reset();
configureBiometricNativePort(createMockBiometricNativePort({ platform: "ios" }).port);
const supabase = fakeSupabase(baseSession);
const enrolled = await enrollBiometricSession(supabase, "aehuszoadgqtbkxsliyy");
assert.equal(enrolled.ok, true);
assert.equal(await isBiometricUnlockEnabled(), true);

console.log("cold start locks and strips web storage");
window.localStorage.setItem("sb-test-auth-token", "leak");
markSupabaseAuthStorageBiometricMode(true);
const mode = await prepareBiometricColdStart();
assert.equal(mode, "locked");
assert.equal(isBiometricRuntimeLocked(), true);
stripPlaintextSupabaseAuthFromWebStorage();
assert.equal(window.localStorage.getItem("sb-test-auth-token"), null);

console.log("unlock restores session");
const unlocked = await unlockBiometricSession(supabase);
assert.equal(unlocked.ok, true);
assert.equal(unlocked.session.access_token, "access-token");

console.log("failed auth returns cancelled");
reset();
configureBiometricNativePort(createMockBiometricNativePort({
    platform: "android",
    authenticateCancelled: true,
}).port);
const cancelled = await enrollBiometricSession(fakeSupabase(baseSession), "ref");
assert.equal(cancelled.ok, false);
assert.equal(cancelled.cancelled, true);

console.log("unavailable hardware blocks enroll");
reset();
configureBiometricNativePort(createMockBiometricNativePort({
    platform: "android",
    unavailable: true,
    hardwareAvailable: false,
    deviceIsSecure: false,
}).port);
const blocked = await enrollBiometricSession(fakeSupabase(baseSession), "ref");
assert.equal(blocked.ok, false);
assert.equal(blocked.code, "unavailable");

console.log("revoked session clears enrollment");
reset();
configureBiometricNativePort(createMockBiometricNativePort({ platform: "ios" }).port);
const supabaseRevoked = {
    auth: {
        async getSession() {
            return { data: { session: baseSession }, error: null };
        },
        async setSession() {
            return { data: { session: null }, error: { message: "revoked" } };
        },
    },
};
await enrollBiometricSession(supabaseRevoked, "aehuszoadgqtbkxsliyy");
await prepareBiometricColdStart();
const badUnlock = await unlockBiometricSession(supabaseRevoked);
assert.equal(badUnlock.ok, false);
assert.equal(badUnlock.code, "session_revoked");
assert.equal(await isBiometricUnlockEnabled(), false);

console.log("disable removes credentials");
reset();
configureBiometricNativePort(createMockBiometricNativePort({ platform: "ios" }).port);
await enrollBiometricSession(fakeSupabase(baseSession), "ref");
await disableBiometricSession();
assert.equal(await isBiometricUnlockEnabled(), false);

console.log("biometric-session.test.mjs PASS");