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
assert.equal((sql.match(/update public\./g) || []).length, 4, "backfill per table");

console.log("producer-credits-migration.test.mjs: PASS");