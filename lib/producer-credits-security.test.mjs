import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { producerCreditsColumnFallbackBlocked, producerCreditsRequireJsonbColumn } from "./producer-credits.ts";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const apiPaths = [
    "app/api/upload-audio/route.ts",
    "app/api/video-upload/route.ts",
    "app/api/albums/create/route.ts",
    "app/api/albums/route.ts",
    "app/api/songs/[id]/route.ts",
    "app/api/videos/[id]/route.ts",
    "app/api/producers/route.ts",
];

for (const rel of apiPaths) {
    const source = read(rel);
    assert.doesNotMatch(source, /auth\.admin\.createUser/, `${rel} must not create accounts from credits`);
    assert.doesNotMatch(source, /insert\(\s*\{[^}]*display_name[^}]*external/i, `${rel} must not provision users from external names`);
}

const lib = read("lib/producer-credits.ts");
assert.match(lib, /not ownership, payouts, or account creation/);

const migration = read("supabase/migrations/202612301830_content_producer_credits.sql");
assert.match(migration, /does not grant ownership or payouts/);
assert.doesNotMatch(migration, /\buser_roles\b|\bauth\.users\b|\binsert into public\.profiles\b/i);

const field = read("components/upload/producer-credits-field.tsx");
assert.match(field, /producerProfileId: null/);
assert.match(field, /mdb-producer-credits-remove/);
assert.match(field, /addExternal/);

assert.equal(producerCreditsRequireJsonbColumn([{ producerProfileId: null, displayName: "A" }]), false);
assert.equal(producerCreditsRequireJsonbColumn([
    { producerProfileId: null, displayName: "A" },
    { producerProfileId: null, displayName: "B" },
]), true);
const blocked = producerCreditsColumnFallbackBlocked({
    producer_credits: [
        { producerProfileId: null, displayName: "A" },
        { producerProfileId: null, displayName: "B" },
    ],
});
assert.equal(blocked.blocked, true);

console.log("producer-credits-security.test.mjs: PASS");