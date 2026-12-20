#!/usr/bin/env node
/**
 * Android backup / device-transfer policy check. Offline; reads files only.
 *
 *   node scripts/verify-android-backup-policy.mjs                   # merged manifests checked when present
 *   node scripts/verify-android-backup-policy.mjs --require-merged  # also fail if debug/release merged manifests are absent
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { assessAndroidBackupPolicy } from "../lib/android-backup-policy.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const result = assessAndroidBackupPolicy(root, { requireMerged: process.argv.includes("--require-merged") });

console.log("Android backup / device-transfer policy\n");
for (const check of result.checks) {
    console.log(`${check.ok ? "PASS" : "FAIL"}  ${check.name} — ${check.detail}`);
}
console.log(`\nANDROID_BACKUP_POLICY=${result.ok ? "PASS" : "FAIL"}`);
process.exit(result.ok ? 0 : 1);
