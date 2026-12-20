/**
 * Phase 10S.5 — static verification of songs bucket storage guard migration.
 * Run: node lib/songs-bucket-storage-guard-migration.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const migrationPath = join(
    root,
    "supabase/migrations/202612171030_songs_bucket_storage_select_guard.sql",
);
const videoMigrationPath = join(
    root,
    "supabase/migrations/202612141200_video_catalog_rls_and_storage_guard.sql",
);
const migration = readFileSync(migrationPath, "utf8");
const videoMigration = readFileSync(videoMigrationPath, "utf8");

function extractPolicyBody(sql, policyName) {
    const re = new RegExp(
        `create policy ${policyName}[\\s\\S]*?using \\(([\\s\\S]*?)\\);`,
        "i",
    );
    const match = sql.match(re);
    return match ? match[1].trim() : "";
}

// Songs migration scope: new guards only; no video policy drops.
assert.ok(migration.includes("songs_bucket_select_guard"), "songs guard policy");
assert.ok(migration.includes("app_authenticated_songs_bucket_read_v2"), "songs owner read");
assert.ok(!/drop policy if exists videos_bucket_select_guard/i.test(migration), "must not drop videos guard");
assert.ok(!/drop policy if exists app_authenticated_videos_bucket_read_v2/i.test(migration), "must not drop video owner read");
assert.ok(!/public\.videos/i.test(migration), "must not touch public.videos metadata");

// app_public_bucket_read_v2: songs removed, producer-beats retained.
const publicReadBody = extractPolicyBody(migration, "app_public_bucket_read_v2");
assert.ok(publicReadBody.includes("'producer-beats'"), "producer-beats still public-read");
assert.ok(publicReadBody.includes("'covers'"), "covers still public-read");
assert.ok(!publicReadBody.includes("'songs'"), "songs removed from public read");
assert.ok(!publicReadBody.includes("'videos'"), "videos stay removed from public read");

// Boundary: songs removed from anon whitelist branch.
const boundaryBody = extractPolicyBody(migration, "app_bucket_select_boundary_v2");
assert.ok(boundaryBody.includes("bucket_id = 'songs'"), "songs authenticated branch");
assert.ok(boundaryBody.includes("bucket_id = 'videos'"), "videos branch preserved");

// Before state (video migration): songs still in public read — documents regression we're fixing.
const beforePublic = extractPolicyBody(videoMigration, "app_public_bucket_read_v2");
assert.ok(beforePublic.includes("'songs'"), "fixture: prior migration still lists songs");

// Guard pattern parity with videos (bucket id substituted).
const videoGuard = extractPolicyBody(videoMigration, "videos_bucket_select_guard");
const songsGuard = extractPolicyBody(migration, "songs_bucket_select_guard");
assert.equal(
    videoGuard.replace(/videos/g, "SONS"),
    songsGuard.replace(/songs/g, "SONS"),
    "songs guard structure matches videos guard",
);

// Service role: migration must not REVOKE grants (RLS bypass unchanged).
assert.ok(!/revoke\s+select\s+on\s+storage\.objects/i.test(migration), "no grant revocation");

// Preflight requires videos guard present.
assert.ok(migration.includes("videos_bucket_select_guard missing"), "depends on 8G video migration");

console.log("songs-bucket-storage-guard-migration.test.mjs PASS");