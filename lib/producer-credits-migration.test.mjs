import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const sqlPath = path.join(root, "supabase/migrations/202612301830_content_producer_credits.sql");
const sql = fs.readFileSync(sqlPath, "utf8");

for (const table of ["songs", "videos", "albums", "producer_beats"]) {
    assert.match(sql, new RegExp(`alter table public\\.${table}[\\s\\S]*producer_credits jsonb`, "i"), `${table} migration`);
}

assert.match(sql, /default '\[\]'::jsonb/);
assert.ok(sql.includes("$videos_producer_credits_backfill$"), "videos schema-aware backfill");
assert.equal((sql.match(/^update public\./gm) || []).length, 3, "direct backfill for songs/albums/producer_beats");

console.log("producer-credits-migration.test.mjs: PASS");