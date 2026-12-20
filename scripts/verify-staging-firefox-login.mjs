/**
 * Firefox Playwright login against the running localhost:3010 build.
 * Compares submitted Auth password to fixture via SHA-256 match flag only (no values logged).
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { firefox } from "playwright";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const accountsPath = join(root, "tmp-creator-upload-agreement-e2e/accounts.env");
if (!existsSync(accountsPath)) {
    console.error("FAIL accounts.env missing");
    process.exit(1);
}

function parseEnv(text) {
    const out = {};
    for (const line of text.split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        const i = t.indexOf("=");
        if (i < 0) continue;
        out[t.slice(0, i).trim()] = t.slice(i + 1).trim();
    }
    return out;
}

function sha256(text) {
    return createHash("sha256").update(text, "utf8").digest();
}

function safeEqual(a, b) {
    const ba = sha256(a);
    const bb = sha256(b);
    return timingSafeEqual(ba, bb);
}

const accounts = parseEnv(readFileSync(accountsPath, "utf8"));
const baseUrl = accounts.MDB_CUA_E2E_BASE_URL || "http://localhost:3010";
const expectedRef = accounts.MDB_CUA_E2E_EXPECTED_PROJECT_REF || "jzlegcbotqfzevtczwhx";

const cases = [
    {
        label: "account_a_firefox_type",
        email: accounts.MDB_CUA_E2E_ACCOUNT_A_EMAIL,
        password: accounts.MDB_CUA_E2E_ACCOUNT_A_PASSWORD,
        mode: "type",
    },
    {
        label: "account_a_firefox_autofill_no_events",
        email: accounts.MDB_CUA_E2E_ACCOUNT_A_EMAIL,
        password: accounts.MDB_CUA_E2E_ACCOUNT_A_PASSWORD,
        mode: "autofill_no_events",
    },
    {
        label: "account_b_firefox_type",
        email: accounts.MDB_CUA_E2E_ACCOUNT_B_EMAIL,
        password: accounts.MDB_CUA_E2E_ACCOUNT_B_PASSWORD,
        mode: "type",
    },
];

const browser = await firefox.launch({ headless: true });
const results = [];

for (const testCase of cases) {
    const page = await browser.newPage();
    const authMeta = [];
    page.on("request", (req) => {
        const url = req.url();
        if (!url.includes("/auth/v1/token") || req.method() !== "POST") return;
        let host = "";
        try {
            host = new URL(url).hostname;
        }
        catch {
            host = "";
        }
        let passwordMatchesFixture = false;
        let submittedPasswordLen = 0;
        let submittedEmailMatch = false;
        try {
            const body = req.postDataJSON();
            if (body?.password) {
                submittedPasswordLen = String(body.password).length;
                passwordMatchesFixture = safeEqual(String(body.password), testCase.password);
            }
            if (body?.email) {
                submittedEmailMatch = String(body.email).toLowerCase() === testCase.email.toLowerCase();
            }
        }
        catch {
            // ignore
        }
        authMeta.push({
            host,
            submittedPasswordLen,
            submittedEmailMatch,
            passwordMatchesFixture,
        });
    });

    const consoleLogs = [];
    page.on("console", (msg) => {
        const text = msg.text();
        if (text.includes("[auth] staging-sign-in-surface") || text.includes("[auth] sign-in failed")) {
            consoleLogs.push(text.slice(0, 500));
        }
    });

    await page.goto(`${baseUrl}/?login=1`, { waitUntil: "networkidle" });

    const emailInput = page.locator('form.auth-form input[name="email"]');
    const passwordInput = page.locator('form.auth-form input[name="password"]');

    if (testCase.mode === "autofill_no_events") {
        await page.evaluate(({ email, password }) => {
            const form = document.querySelector("form.auth-form");
            const emailEl = form?.querySelector('input[name="email"]');
            const passEl = form?.querySelector('input[name="password"]');
            if (emailEl) emailEl.value = email;
            if (passEl) passEl.value = password;
        }, { email: testCase.email, password: testCase.password });
    }
    else {
        await emailInput.fill(testCase.email);
        await passwordInput.fill(testCase.password);
    }

    await page.locator('form.auth-form button[type="submit"]').click();
    await page.waitForTimeout(5000);

    const authHost = authMeta[0]?.host || "";
    const authRef = authHost.replace(/\.supabase\.co$/, "");
    const shellVisible = await page.locator(".sidebar, [data-mdb-app-shell=\"true\"]").first().isVisible().catch(() => false);
    const signInFailedInvalid = consoleLogs.some((line) => line.includes("invalid_credentials"));

    results.push({
        label: testCase.label,
        authRef,
        refMatch: authRef === expectedRef,
        passwordMatchesFixture: authMeta.some((m) => m.passwordMatchesFixture),
        submittedPasswordLen: authMeta[0]?.submittedPasswordLen ?? 0,
        expectedPasswordLen: testCase.password.length,
        submittedEmailMatch: authMeta[0]?.submittedEmailMatch ?? false,
        signInFailedInvalid,
        reachedShell: shellVisible,
        consoleTail: consoleLogs.slice(-2),
    });
    await page.close();
}

await browser.close();

const pass = results.every((r) =>
    r.refMatch
    && r.passwordMatchesFixture
    && r.submittedEmailMatch
    && !r.signInFailedInvalid
    && r.reachedShell
    && r.submittedPasswordLen === r.expectedPasswordLen);

if (!pass) {
    console.error("FAIL verify-staging-firefox-login", JSON.stringify(results, null, 2));
    process.exit(1);
}
console.log("PASS verify-staging-firefox-login", JSON.stringify(results, null, 2));