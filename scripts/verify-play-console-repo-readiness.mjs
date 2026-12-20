#!/usr/bin/env node
/**
 * Play Console worksheet column A — static repo readiness (no secrets, no Console API).
 * Complements scripts/verify-google-play-trust-features.mjs
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const results = [];

function record(name, ok, detail = "") {
    results.push({ name, ok: Boolean(ok), detail: String(detail || "") });
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function read(rel) {
    const full = path.join(root, rel);
    if (!existsSync(full)) return "";
    return readFileSync(full, "utf8");
}

const gradle = read("android/app/build.gradle");
const variables = read("android/variables.gradle");
const capacitor = read("capacitor.config.ts");
const legalPolicies = read("lib/legal-policies.ts");
const legalContent = read("lib/legal-policy-content.ts");

record("applicationId com.digitalmusicdatabase.app", /applicationId\s+"com\.digitalmusicdatabase\.app"/.test(gradle));
record("versionName 1.0.0", /versionName\s+"1\.0\.0"/.test(gradle));
record("versionCode 1", /versionCode\s+1\b/.test(gradle));
record("targetSdk 36", variables.includes("targetSdkVersion = 36"));
record("minSdk 24", variables.includes("minSdkVersion = 24"));
record(
    "Capacitor server url production www",
    capacitor.includes("digitalmusicdatabase.com") && !capacitor.includes("localhost"),
);
record(
    "privacy policy slug + content",
    legalPolicies.includes('slug: "privacy"') && legalContent.includes("privacy"),
);
record(
    "terms slug + content",
    legalPolicies.includes('slug: "terms"') && legalContent.length > 0,
);
record(
    "release signing env-based (mdb-release-signing.gradle)",
    read("android/app/mdb-release-signing.gradle").includes("MDB_ANDROID_UPLOAD_KEYSTORE_PATH")
        && !gradle.includes('storePassword "'),
);
record(
    "account deletion public page",
    read("app/account-deletion/page.tsx").includes("account-deletion"),
);

const failed = results.filter((row) => !row.ok).length;
console.log(`\nPLAY_CONSOLE_REPO_READINESS_FAILS=${failed}`);
process.exit(failed ? 1 : 0);