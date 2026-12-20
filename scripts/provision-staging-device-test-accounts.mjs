#!/usr/bin/env node
/**
 * Create or verify the staging device-test accounts (10S.58).
 *
 *   node scripts/provision-staging-device-test-accounts.mjs [--check-only]
 *
 * Requires the local staging server (`NEXT_TELEMETRY_DISABLED=1 node scripts/run-staging-dev.mjs`).
 * Network: staging Supabase project and http://127.0.0.1:3010 only.
 * Credentials are written to ~/.config/mdb-android/staging-device-test-accounts.env (mode 600), never printed.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { findStagingEnvFile, parseEnvText } from "../lib/android-staging-isolation.mjs";
import {
    ACCOUNT_SPECS,
    checkStagingServerIdentity,
    createGuardedFetch,
    credentialKeys,
    DEFAULT_CREDENTIALS_PATH,
    formatAccountResult,
    formatCredentialsText,
    parseCredentialsText,
    provisionAccount,
    resolveStagingTarget,
    STAGING_APP_ORIGIN,
    STAGING_SUPABASE_ORIGIN,
} from "../lib/staging-device-test-accounts.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const checkOnly = process.argv.includes("--check-only");

const envPath = findStagingEnvFile(root);
if (!envPath) {
    console.log("PRECONDITION  staging env file not found");
    process.exit(2);
}
const target = resolveStagingTarget(parseEnvText(readFileSync(envPath, "utf8")));
if (!target.ok) {
    console.log(`PRECONDITION  staging env rejected:\n  ${target.issues.join("\n  ")}`);
    process.exit(2);
}

const guardedFetch = createGuardedFetch(globalThis.fetch.bind(globalThis), [STAGING_SUPABASE_ORIGIN, STAGING_APP_ORIGIN]);
globalThis.fetch = guardedFetch;

const identity = await checkStagingServerIdentity(guardedFetch);
console.log(`${identity.ok ? "PASS" : "FAIL"}  local staging server identity — ${identity.detail}`);
if (!identity.ok) {
    console.log("PRECONDITION  start the staging launcher first: NEXT_TELEMETRY_DISABLED=1 node scripts/run-staging-dev.mjs");
    process.exit(2);
}

const stored = existsSync(DEFAULT_CREDENTIALS_PATH) ? parseCredentialsText(readFileSync(DEFAULT_CREDENTIALS_PATH, "utf8")) : {};
const credentials = {};
const results = [];
for (const spec of ACCOUNT_SPECS) {
    const keys = credentialKeys(spec);
    const storedPassword = stored[keys.email] === spec.email ? stored[keys.password] || "" : "";
    let result;
    try {
        result = await provisionAccount(spec, { fetchImpl: guardedFetch, target, storedPassword, checkOnly });
    } catch (error) {
        result = { key: spec.key, email: spec.email, accountType: spec.accountType, action: "error", steps: [{ name: "provisioning", ok: false, detail: String(error?.message || error).slice(0, 160) }], checks: [], ok: false };
    }
    results.push(result);
    if (result.password) credentials[spec.key] = { email: spec.email, password: result.password };
    else if (storedPassword) credentials[spec.key] = { email: spec.email, password: storedPassword };
    console.log(formatAccountResult(result));
}

const nextText = formatCredentialsText(credentials);
const previousText = existsSync(DEFAULT_CREDENTIALS_PATH) ? readFileSync(DEFAULT_CREDENTIALS_PATH, "utf8") : "";
if (!checkOnly && Object.keys(credentials).length && nextText !== previousText) {
    mkdirSync(dirname(DEFAULT_CREDENTIALS_PATH), { recursive: true, mode: 0o700 });
    const tmp = `${DEFAULT_CREDENTIALS_PATH}.tmp`;
    writeFileSync(tmp, nextText, { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, DEFAULT_CREDENTIALS_PATH);
    console.log(`credentials written: ${DEFAULT_CREDENTIALS_PATH} (mode 600; values not shown)`);
} else {
    console.log(`credentials file unchanged: ${DEFAULT_CREDENTIALS_PATH}`);
}

const ok = results.every((r) => r.ok);
console.log(`STAGING_DEVICE_TEST_ACCOUNTS=${ok ? "PASS" : "FAIL"}`);
process.exit(ok ? 0 : 1);
