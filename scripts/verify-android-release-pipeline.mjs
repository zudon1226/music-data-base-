#!/usr/bin/env node
/**
 * Static verification for Android release bundle pipeline (10S.37).
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
    assessAndroidVersionConsistency,
    assessCapacitorPluginRegistration,
    assessGeneratedCapacitorReleaseConfig,
    assessLocalAabArtifact,
    GENERATED_CAPACITOR_CONFIG_REL,
    assessReleaseCapacitorServer,
    assessReleaseGradleConfiguration,
    assessUploadSigningEnv,
    formatPrerequisiteReport,
    RELEASE_AAB_REL_PATH,
    UPLOAD_SIGNING_ENV_KEYS,
} from "../lib/android-release-pipeline.mjs";
import { assessAndroidBackupPolicy } from "../lib/android-backup-policy.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const results = [];

function record(name, ok, detail = "") {
    results.push({ name, ok: Boolean(ok), detail: String(detail || "") });
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

record("gradlew present", existsSync(join(root, "android/gradlew")));

const version = assessAndroidVersionConsistency(root);
record("applicationId + version consistency", version.ok, version.ok ? "gradle + capacitor" : version.issues.join(", "));

const gradle = assessReleaseGradleConfiguration(root);
record("release signing gradle (env-only)", gradle.ok, gradle.issues.join(", ") || "mdb-release-signing.gradle");

record("Capacitor production server", assessReleaseCapacitorServer(root).ok, "www host only");

if (existsSync(join(root, GENERATED_CAPACITOR_CONFIG_REL))) {
    const generated = assessGeneratedCapacitorReleaseConfig(root);
    record("generated Capacitor config is the Production release config", generated.ok, generated.ok ? generated.url : generated.issues.join("; "));
} else {
    record("generated Capacitor config is the Production release config", true, "not generated yet (build runner checks after sync)");
}

for (const check of assessAndroidBackupPolicy(root).checks) {
    record(`backup policy: ${check.name}`, check.ok, check.detail);
}

const plugins = assessCapacitorPluginRegistration(root);
record(
    "native plugin registration",
    plugins.ok,
    plugins.ok ? plugins.plugins.map((p) => p.project).join(", ") : plugins.issues.join("; "),
);

const pkgScripts = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).scripts || {};
const validationScript = String(pkgScripts["build:android:bundle:validation"] || "");
record(
    "validation script runs Capacitor sync",
    validationScript.includes("--validation-only") && !validationScript.includes("--skip-cap-sync"),
    validationScript,
);

const signing = assessUploadSigningEnv(process.env, { repoRoot: root });
const pre = formatPrerequisiteReport(root, process.env);
for (const line of pre.lines) {
    record(`prereq ${line.split("=")[0]}`, true, line);
}
record(
    "upload signing env (optional here)",
    true,
    signing.ready ? "configured — Play-upload path available" : `not set — set ${UPLOAD_SIGNING_ENV_KEYS.join(", ")}`,
);

const aab = assessLocalAabArtifact(root);
record(
    "local release AAB artifact",
    true,
    aab.exists ? `${RELEASE_AAB_REL_PATH} ${aab.bytes} bytes ${aab.detail}` : "not built in this environment (run build:android:bundle:validation)",
);

const failed = results.filter((r) => !r.ok).length;
console.log(`\nANDROID_RELEASE_PIPELINE_VERIFY_FAILS=${failed}`);
process.exit(failed ? 1 : 0);