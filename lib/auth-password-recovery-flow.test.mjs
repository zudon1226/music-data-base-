/**
 * Static/unit checks for password recovery helpers (no Supabase, no Production credentials).
 */
import assert from "node:assert/strict";
import { createTsJiti } from "./test-ts-jiti.mjs";

const jiti = createTsJiti();
const {
    isSupabasePasswordRecoveryUrl,
    clearSupabaseAuthFragmentFromUrl,
    resolvePasswordRecoveryRedirectUrl,
} = jiti("./auth-password-recovery-flow.ts");

const prevSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
process.env.NEXT_PUBLIC_SITE_URL = "https://digitalmusicdatabase.com/";
assert.equal(resolvePasswordRecoveryRedirectUrl(), "https://digitalmusicdatabase.com");

let replaced = "";
globalThis.window = {
    location: {
        hash: "#type=recovery&access_token=redacted",
        pathname: "/",
        search: "?tab=auth",
        origin: "https://staging.example.com",
    },
    history: {
        state: null,
        replaceState(_state, _title, url) {
            replaced = String(url);
        },
    },
};

process.env.NEXT_PUBLIC_SITE_URL = "";
assert.equal(
    resolvePasswordRecoveryRedirectUrl(),
    "https://staging.example.com",
);
if (prevSiteUrl === undefined) {
    delete process.env.NEXT_PUBLIC_SITE_URL;
} else {
    process.env.NEXT_PUBLIC_SITE_URL = prevSiteUrl;
}

assert.equal(isSupabasePasswordRecoveryUrl(), true);
window.location.hash = "#type=signup";
assert.equal(isSupabasePasswordRecoveryUrl(), false);
window.location.hash = "";
assert.equal(isSupabasePasswordRecoveryUrl(), false);

clearSupabaseAuthFragmentFromUrl();
assert.equal(replaced, "/?tab=auth");

delete globalThis.window;

console.log("auth-password-recovery-flow.test.mjs passed");