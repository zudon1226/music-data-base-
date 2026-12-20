/**
 * Direct staging signInWithPassword using fixture accounts.env (no secrets in output).
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
    PREVIEW_STAGING_SUPABASE_PROJECT_REF,
    readSupabaseAnonKey,
    resolveBrowserSupabaseProjectSelection,
} from "../lib/supabase-config.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const stagingFile = [join(root, ".env.staging.local"), join(root, "..", ".env.staging.local")].find(existsSync);
if (stagingFile) {
    for (const line of readFileSync(stagingFile, "utf8").split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        const i = t.indexOf("=");
        if (i < 0) continue;
        const key = t.slice(0, i).trim();
        if (!process.env[key]) {
            process.env[key] = t.slice(i + 1).trim();
        }
    }
}
process.env.VERCEL_ENV = process.env.VERCEL_ENV || "preview";
process.env.VERCEL = process.env.VERCEL || "1";

const accountsPath = [
    join(root, "tmp-creator-upload-agreement-e2e/accounts.env"),
    join(root, "..", "tmp-creator-upload-agreement-e2e/accounts.env"),
].find(existsSync);

function parseAccountsEnv(text) {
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

if (!accountsPath) {
    console.error("FAIL accounts.env not found");
    process.exit(1);
}

const accounts = parseAccountsEnv(readFileSync(accountsPath, "utf8"));
const selection = resolveBrowserSupabaseProjectSelection();
const anonKey = readSupabaseAnonKey();
const authHost = new URL(selection.projectUrl).hostname;

const client = createClient(selection.projectUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
});

async function tryAccount(label, emailKey, passwordKey) {
    const email = accounts[emailKey];
    const password = accounts[passwordKey];
    if (!email || !password) {
        return { label, skipped: true };
    }
    const { data, error } = await client.auth.signInWithPassword({ email, password });
    return {
        label,
        email,
        passwordLen: password.length,
        ok: Boolean(data.session),
        errorCode: error?.code || null,
        errorMessage: error?.message ? String(error.message).slice(0, 80) : null,
    };
}

const results = await Promise.all([
    tryAccount("account_a", "MDB_CUA_E2E_ACCOUNT_A_EMAIL", "MDB_CUA_E2E_ACCOUNT_A_PASSWORD"),
    tryAccount("account_b", "MDB_CUA_E2E_ACCOUNT_B_EMAIL", "MDB_CUA_E2E_ACCOUNT_B_PASSWORD"),
]);

const report = {
    stagingFile: stagingFile || null,
    accountsFile: accountsPath,
    projectRef: selection.projectRef,
    expectedRef: PREVIEW_STAGING_SUPABASE_PROJECT_REF,
    authHost,
    browserMode: selection.mode,
    results,
};

const allOk = results.every((r) => r.skipped || r.ok);
if (selection.projectRef !== PREVIEW_STAGING_SUPABASE_PROJECT_REF || !allOk) {
    console.error("FAIL compare-staging-direct-auth", JSON.stringify(report, null, 2));
    process.exit(1);
}
console.log("PASS compare-staging-direct-auth", JSON.stringify(report, null, 2));