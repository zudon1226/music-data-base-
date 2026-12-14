/**
 * Static checks for Phase 8G migration completeness (no database).
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const migrationPath = join(root, "supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql");
const hotfixEvidence = join(root, "tmp/phase8p-rc-isolation/evidence/phase8g-recovered-hotfix-sql.sql");

const sql = readFileSync(migrationPath, "utf8");
const hotfix = readFileSync(hotfixEvidence, "utf8");

const required = [
    "videos_anon_read_clear_catalog",
    "videos_authenticated_read_catalog_and_own",
    "videos_bucket_select_guard",
    "app_authenticated_videos_bucket_read_v2",
    "app_public_bucket_read_v2",
    "app_bucket_select_boundary_v2",
];

const failures = [];
for (const name of required) {
    if (!sql.includes(name)) {
        failures.push(`migration_missing_policy:${name}`);
    }
}
if (sql.includes("'videos'") && sql.match(/app_public_bucket_read_v2[\s\S]*?ringtone-previews/)) {
    const publicBlock = sql.split("create policy app_public_bucket_read_v2")[1]?.split(");")[0] || "";
    if (publicBlock.includes("'videos'")) {
        failures.push("app_public_bucket_read_v2_still_lists_videos");
    }
}
if (!hotfix.includes("app_authenticated_videos_bucket_read_v2")) {
    failures.push("hotfix_evidence_incomplete");
}
const migrationTail = sql.split("-- Storage HTTP /object/videos/*")[1]?.split("commit;")[0] || "";
if (!migrationTail.includes("drop policy if exists app_public_bucket_read_v2")) {
    failures.push("migration_missing_public_read_hotfix_section");
}
if (!migrationTail.trim() || !hotfix.includes("drop policy if exists app_bucket_select_boundary_v2")) {
    failures.push("hotfix_evidence_incomplete_boundary");
}

if (failures.length) {
    console.error("FAIL verify-video-catalog-migration-static", failures);
    process.exit(1);
}
console.log("PASS verify-video-catalog-migration-static", { policies: required.length });