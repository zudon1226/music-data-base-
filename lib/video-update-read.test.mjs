import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTsJiti } from "./test-ts-jiti.mjs";

const jiti = createTsJiti();
const reader = jiti("./video-update-read.ts");

const VIDEO_ID = "d515c819-e1a1-4332-98f4-bf9c99989fbc";
const MISSING_PRODUCER_PROFILE = { code: "42703", message: "column videos.producer_profile_id does not exist" };

function fakeClient(responses) {
    const selects = [];
    const queue = [...responses];
    const reader = async (columns) => {
        selects.push(columns);
        return queue.shift() ?? { data: null, error: new Error("unexpected read") };
    };
    return { selects, reader };
}

// Schema with producer_profile_id: one read, full ownership columns.
{
    const row = { id: VIDEO_ID, views: 4, user_id: "u", artist_id: null, producer_id: null, producer_profile_id: "p" };
    const client = fakeClient([{ data: row, error: null }]);
    const result = await reader.readVideoRowForUpdate(client.reader);
    assert.deepEqual(result, { data: row, error: null });
    assert.deepEqual(client.selects, [reader.VIDEO_UPDATE_READ_SELECT]);
}

// Staging schema without videos.producer_profile_id (42703): retried without that column only.
{
    const row = { id: VIDEO_ID, views: 4, user_id: "u", artist_id: null, producer_id: null };
    const client = fakeClient([{ data: null, error: MISSING_PRODUCER_PROFILE }, { data: row, error: null }]);
    const result = await reader.readVideoRowForUpdate(client.reader);
    assert.deepEqual(result, { data: row, error: null });
    assert.deepEqual(client.selects, [reader.VIDEO_UPDATE_READ_SELECT, reader.VIDEO_UPDATE_READ_SELECT_WITHOUT_PRODUCER_PROFILE]);
    assert.equal(reader.VIDEO_UPDATE_READ_SELECT_WITHOUT_PRODUCER_PROFILE.split(",").includes("producer_profile_id"), false);
    assert.deepEqual(
        reader.VIDEO_UPDATE_READ_SELECT_WITHOUT_PRODUCER_PROFILE.split(","),
        reader.VIDEO_UPDATE_READ_SELECT.split(",").filter((column) => column !== "producer_profile_id"),
    );
}

// Other errors are returned unchanged with no retry (missing views column, permission, network).
for (const error of [
    { code: "42703", message: "column videos.views does not exist" },
    { code: "42501", message: "permission denied for table videos" },
    new Error("fetch failed"),
]) {
    const client = fakeClient([{ data: null, error }]);
    const result = await reader.readVideoRowForUpdate(client.reader);
    assert.equal(result.error, error);
    assert.equal(result.data, null);
    assert.equal(client.selects.length, 1);
}

// A failing fallback read is surfaced, not masked.
{
    const fallbackError = { code: "PGRST301", message: "JWT expired" };
    const client = fakeClient([{ data: null, error: MISSING_PRODUCER_PROFILE }, { data: null, error: fallbackError }]);
    const result = await reader.readVideoRowForUpdate(client.reader);
    assert.equal(result.error, fallbackError);
    assert.equal(client.selects.length, 2);
}

// Missing row stays a "not found" result.
{
    const client = fakeClient([{ data: null, error: null }]);
    assert.deepEqual(await reader.readVideoRowForUpdate(client.reader), { data: null, error: null });
}

// DELETE read: same fallback, keeping storage columns needed for Storage cleanup.
{
    const row = { storage_path: "s", video_url: "", user_id: "u", artist_id: null, producer_id: null, producer_profile_id: "p" };
    const client = fakeClient([{ data: row, error: null }]);
    assert.deepEqual(await reader.readVideoRowForDelete(client.reader), { data: row, error: null });
    assert.deepEqual(client.selects, [reader.VIDEO_DELETE_READ_SELECT]);
}
{
    const row = { storage_path: "s", video_url: "", user_id: "u", artist_id: null, producer_id: null };
    const client = fakeClient([{ data: null, error: MISSING_PRODUCER_PROFILE }, { data: row, error: null }]);
    assert.deepEqual(await reader.readVideoRowForDelete(client.reader), { data: row, error: null });
    assert.deepEqual(client.selects, [reader.VIDEO_DELETE_READ_SELECT, reader.VIDEO_DELETE_READ_SELECT_WITHOUT_PRODUCER_PROFILE]);
    assert.deepEqual(
        reader.VIDEO_DELETE_READ_SELECT_WITHOUT_PRODUCER_PROFILE.split(","),
        reader.VIDEO_DELETE_READ_SELECT.split(",").filter((column) => column !== "producer_profile_id"),
    );
    assert.ok(reader.VIDEO_DELETE_READ_SELECT_WITHOUT_PRODUCER_PROFILE.split(",").includes("storage_path"));
}
{
    const error = { code: "42501", message: "permission denied for table videos" };
    const client = fakeClient([{ data: null, error }]);
    const result = await reader.readVideoRowForDelete(client.reader);
    assert.equal(result.error, error);
    assert.equal(client.selects.length, 1);
}

assert.equal(reader.isUndefinedColumnError(MISSING_PRODUCER_PROFILE, "producer_profile_id"), true);
assert.equal(reader.isUndefinedColumnError({ code: "42703", message: "column videos.producer_name does not exist" }, "producer_profile_id"), false);
assert.equal(reader.isUndefinedColumnError(null, "producer_profile_id"), false);

// Route wiring: PATCH and DELETE use the helpers; view counts stay server-incremented; ownership checks unchanged.
{
    const root = join(dirname(fileURLToPath(import.meta.url)), "..");
    const route = readFileSync(join(root, "app/api/videos/[id]/route.ts"), "utf8");
    const patch = route.slice(route.indexOf("export async function PATCH"), route.indexOf("export async function DELETE"));
    assert.match(patch, /const \{ data: video, error: readError \} = await readVideoRowForUpdate\(\(columns\) => supabase\n\s+\.from\("videos"\)\n\s+\.select\(columns\)\n\s+\.eq\("id", id\)\n\s+\.maybeSingle\(\)\);/);
    assert.equal(patch.includes('.select("id,views,user_id,artist_id,producer_id,producer_profile_id")'), false);
    assert.match(patch, /updates\.views = Math\.max\(0, Number\(video\.views\) \|\| 0\) \+ 1;/);
    assert.match(patch, /const verified = await resolveRequestUserId\(request\);[\s\S]*readVideoRowForUpdate/);
    assert.match(patch, /if \(Object\.keys\(updates\)\.some\(\(key\) => key !== "views"\)\) \{[\s\S]*Only the uploader can edit this video\./);
    assert.match(patch, /video\.producer_profile_id === userId/);

    const remove = route.slice(route.indexOf("export async function DELETE"));
    assert.match(remove, /const \{ data: video, error: readError \} = await readVideoRowForDelete\(\(columns\) => supabase\n\s+\.from\("videos"\)\n\s+\.select\(columns\)\n\s+\.eq\("id", id\)\n\s+\.maybeSingle\(\)\);/);
    assert.equal(remove.includes('.select("storage_path,video_url,user_id,artist_id,producer_id,producer_profile_id")'), false);
    assert.match(remove, /readVideoRowForDelete[\s\S]*Only the uploader can delete this video\.[\s\S]*deleteStorageObjectStrict/);
    assert.match(remove, /video\.producer_profile_id === userId/);
}

console.log("video-update-read.test.mjs PASS");
