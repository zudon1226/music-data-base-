/**
 * Static verification for login submit + autofill credential resolution.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const page = readFileSync(join(root, "app/page.tsx"), "utf8");
const passwordField = readFileSync(join(root, "components/auth-password-field.tsx"), "utf8");
const credentials = readFileSync(join(root, "lib/auth-login-credentials.ts"), "utf8");
const authClient = readFileSync(join(root, "lib/supabase-auth-client.ts"), "utf8");

const checks = [
    ["resolveAuthLoginCredentials import", page.includes("resolveAuthLoginCredentials")],
    ["submit uses resolveAuthLoginCredentials", page.includes("resolveAuthLoginCredentials(event.currentTarget")],
    ["void handleAuthSubmit", page.includes("void handleAuthSubmit(event)")],
    ["auth submit in-flight ref", page.includes("authSubmitInFlightRef")],
    ["email onInput autofill sync", page.includes("onInput={(event) => setAuthEmail(event.currentTarget.value)}")],
    ["auth form aria-busy", page.includes('aria-busy={authBusy}')],
    ["staging sign-in surface log", page.includes("[auth] staging-sign-in-surface")],
    ["password field onInput autofill", passwordField.includes("onInput:") && passwordField.includes("event.currentTarget.value") && passwordField.includes("onChange")],
    ["credentials dom before state", credentials.includes("fromDomEmail || fromFormEmail || fromStateEmail")],
    ["anon ref validation", authClient.includes("readBrowserValidatedAnonKey")],
    ["client cache meta", authClient.includes("DESKTOP_BROWSER_CLIENT_META_KEY")],
];

let failed = 0;
for (const [label, ok] of checks) {
    if (!ok) {
        console.error("FAIL", label);
        failed += 1;
    }
    else {
        console.log("PASS", label);
    }
}

if (failed) {
    process.exit(1);
}
console.log("verify-auth-login-submit: PASS");