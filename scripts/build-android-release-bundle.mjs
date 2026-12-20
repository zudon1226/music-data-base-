#!/usr/bin/env node
/**
 * Build Android App Bundle (release).
 *
 * Play-submission-ready (signed upload key):
 *   Set MDB_ANDROID_UPLOAD_KEYSTORE_PATH, MDB_ANDROID_UPLOAD_KEYSTORE_PASSWORD,
 *   MDB_ANDROID_UPLOAD_KEY_ALIAS, [MDB_ANDROID_UPLOAD_KEY_PASSWORD]
 *   npm run build:android:bundle
 *
 * Local structural validation only (unsigned, NOT Play-submission-ready):
 *   npm run build:android:bundle:validation
 *
 * Both modes run `npx cap sync android` once before Gradle, so a fresh clone works.
 * Do not run `npm run cap:sync:android` first; it would only repeat the sync.
 *
 * --skip-cap-sync (direct invocation only) reuses previously generated Capacitor files.
 * It is refused (exit 5) when those gitignored files are missing.
 *
 * Exit codes: 0 ok · 1 Gradle/AAB failure · 2 signing incomplete · 3 native prerequisites
 * missing · 4 Node too old for Capacitor sync · 5 Capacitor files missing ·
 * 6 native plugin registration incomplete · 7 generated Capacitor config is not the committed
 * Production URL (e.g. left over from `cap run --live-reload`) or enables cleartext ·
 * other non-zero: Capacitor sync's own exit code.
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { formatPrerequisiteReport, runAndroidBundleBuild } from "../lib/android-release-pipeline.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const validationOnly = process.argv.includes("--validation-only");
const skipCapSync = process.argv.includes("--skip-cap-sync");

const report = formatPrerequisiteReport(root, process.env);
for (const line of report.lines) {
    console.log(`PREREQ ${line}`);
}

const result = runAndroidBundleBuild({
    repoRoot: root,
    env: process.env,
    validationOnly,
    skipCapSync,
    prereq: report.prereq,
});
process.exit(result.exitCode);
