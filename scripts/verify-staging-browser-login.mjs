/**
 * Playwright: submit login from DOM values (incl. autofill simulation). No secrets in stdout.
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const accountsPath = [
    join(root, "tmp-creator-upload-agreement-e2e/accounts.env"),
    join(root, "..", "tmp-creator-upload-agreement-e2e/accounts.env"),
].find(existsSync);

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

const accounts = parseEnv(readFileSync(accountsPath, "utf8"));
const baseUrl = accounts.MDB_CUA_E2E_BASE_URL || "http://localhost:3010";
const expectedRef = accounts.MDB_CUA_E2E_EXPECTED_PROJECT_REF || "jzlegcbotqfzevtczwhx";

const cases = [
    {
        label: "account_a_manual_dom",
        email: accounts.MDB_CUA_E2E_ACCOUNT_A_EMAIL,
        password: accounts.MDB_CUA_E2E_ACCOUNT_A_PASSWORD,
        mode: "type",
    },
    {
        label: "account_a_autofill_sim",
        email: accounts.MDB_CUA_E2E_ACCOUNT_A_EMAIL,
        password: accounts.MDB_CUA_E2E_ACCOUNT_A_PASSWORD,
        mode: "autofill",
        staleReactPassword: "stale-wrong-password",
    },
    {
        label: "account_b_manual_dom",
        email: accounts.MDB_CUA_E2E_ACCOUNT_B_EMAIL,
        password: accounts.MDB_CUA_E2E_ACCOUNT_B_PASSWORD,
        mode: "type",
    },
];

const browser = await chromium.launch({ headless: true });
const results = [];

for (const testCase of cases) {
    const page = await browser.newPage();
    const authRequests = [];
    page.on("request", (req) => {
        const url = req.url();
        if (url.includes("/auth/v1/token") && req.method() === "POST") {
            let host = "";
            try {
                host = new URL(url).hostname;
            }
            catch {
                host = "";
            }
            authRequests.push({ host, grantType: req.postDataJSON?.grant_type || null });
        }
    });

    const consoleLogs = [];
    page.on("console", (msg) => {
        const text = msg.text();
        if (text.includes("[auth] staging-sign-in-surface")) {
            try {
                consoleLogs.push(JSON.parse(text.replace(/^.*\[auth\] staging-sign-in-surface\s*/, "")));
            }
            catch {
                consoleLogs.push({ raw: text.slice(0, 200) });
            }
        }
        if (text.includes("[auth] sign-in failed")) {
            consoleLogs.push({ signInFailed: text.replace(/^.*\[auth\] /, "") });
        }
    });

    await page.goto(`${baseUrl}/?login=1`, { waitUntil: "networkidle" });

    const emailInput = page.locator('input[name="email"]');
    const passwordInput = page.locator('input[name="password"]');

    if (testCase.mode === "autofill") {
        await emailInput.fill("");
        await passwordInput.fill("");
        await page.evaluate(({ email, password, stalePassword }) => {
            const form = document.querySelector("form.auth-form");
            const emailEl = form?.querySelector('input[name="email"]');
            const passEl = form?.querySelector('input[name="password"]');
            if (emailEl) {
                emailEl.value = email;
                emailEl.dispatchEvent(new Event("input", { bubbles: true }));
            }
            if (passEl) {
                passEl.value = password;
                passEl.dispatchEvent(new Event("input", { bubbles: true }));
            }
            window.__mdbStaleReactPassword = stalePassword;
        }, {
            email: testCase.email,
            password: testCase.password,
            stalePassword: testCase.staleReactPassword,
        });
    }
    else {
        await emailInput.fill(testCase.email);
        await passwordInput.fill(testCase.password);
    }

    await page.locator('form.auth-form button[type="submit"]').click();
    await page.waitForTimeout(4000);

    const authMessage = (await page.locator(".auth-message").textContent().catch(() => "")) || "";
    const shellVisible = await page.locator('[data-mdb-app-shell="true"], .sidebar, nav.main-nav').first().isVisible().catch(() => false);
    const authHost = authRequests[0]?.host || "";
    const authRef = authHost.replace(/\.supabase\.co$/, "");
    const signInFailed = consoleLogs.find((e) => e.signInFailed)?.signInFailed || null;
    const loginOk = !signInFailed?.includes("invalid_credentials")
        && !authMessage.toLowerCase().includes("invalid staging credentials");

    results.push({
        label: testCase.label,
        authHost,
        authRef,
        expectedRef,
        refMatch: authRef === expectedRef,
        authRequestCount: authRequests.length,
        passwordLen: testCase.password.length,
        emailLen: testCase.email.length,
        surfaceLog: consoleLogs.find((e) => e.projectRef) || null,
        credentialSources: consoleLogs.find((e) => e.credentialSources)?.credentialSources || null,
        signInFailed,
        loginOk,
        authMessagePreview: authMessage.trim().slice(0, 120),
        reachedShell: shellVisible,
    });
    await page.close();
}

await browser.close();

const allPass = results.every((r) => r.refMatch && r.authRequestCount > 0 && r.loginOk);
if (!allPass) {
    console.error("FAIL verify-staging-browser-login", JSON.stringify(results, null, 2));
    process.exit(1);
}
console.log("PASS verify-staging-browser-login", JSON.stringify(results, null, 2));