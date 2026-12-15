/**
 * Run: npx tsx lib/upload-metadata-idempotency.test.mjs
 */
import assert from "node:assert/strict";
import { createTsJiti } from "./test-ts-jiti.mjs";

const jiti = createTsJiti();
const {
    buildUploadOperationIdentity,
    findExistingSongMetadataForUploadIdentity,
    findExistingVideoMetadataForUploadIdentity,
} = jiti("./upload-metadata-idempotency.ts");

function mockTable(lookup) {
    return {
        from: () => ({
            select: () => ({
                eq: (_column, value) => ({
                    maybeSingle: async () => lookup(value),
                }),
            }),
        }),
    };
}

async function testFirstSaveNoExistingRow() {
    const supabase = mockTable(async () => ({ data: null, error: null }));
    const identity = buildUploadOperationIdentity("user-a", "user-a/song-1.mp3");
    const result = await findExistingSongMetadataForUploadIdentity(supabase, identity);
    assert.equal(result.ok, true);
    assert.equal(result.existing, null);
}

async function testRetrySameIdentity() {
    const existing = { id: "song-1", user_id: "user-a", storage_path: "user-a/song-1.mp3", title: "A" };
    const supabase = mockTable(async () => ({ data: existing, error: null }));
    const identity = buildUploadOperationIdentity("user-a", "user-a/song-1.mp3");
    const result = await findExistingSongMetadataForUploadIdentity(supabase, identity);
    assert.equal(result.ok, true);
    assert.equal(result.existing?.id, "song-1");
}

async function testDifferentPathIndependent() {
    let queried = "";
    const supabase = mockTable(async (path) => {
        queried = path;
        return { data: null, error: null };
    });
    const identity = buildUploadOperationIdentity("user-a", "user-a/song-2.mp3");
    await findExistingSongMetadataForUploadIdentity(supabase, identity);
    assert.equal(queried, "user-a/song-2.mp3");
}

async function testCrossAccountBlocked() {
    const existing = { id: "song-9", user_id: "user-b", storage_path: "user-b/shared-path.mp3" };
    const supabase = mockTable(async () => ({ data: existing, error: null }));
    const identity = buildUploadOperationIdentity("user-a", "user-b/shared-path.mp3");
    const result = await findExistingSongMetadataForUploadIdentity(supabase, identity);
    assert.equal(result.ok, false);
    if (!result.ok) {
        assert.equal(result.status, 403);
    }
}

async function testLookupErrorSafeFailure() {
    const supabase = mockTable(async () => ({ data: null, error: { message: "db down", code: "500" } }));
    const identity = buildUploadOperationIdentity("user-a", "user-a/x.mp3");
    const result = await findExistingVideoMetadataForUploadIdentity(supabase, identity);
    assert.equal(result.ok, false);
    if (!result.ok) {
        assert.equal(result.status, 500);
    }
}

async function testConcurrentDuplicateLogic() {
    const inserts = [];
    const identity = buildUploadOperationIdentity("user-a", "user-a/dup.mp3");
    const supabase = mockTable(async () => ({ data: inserts.length ? inserts[0] : null, error: null }));
    const first = await findExistingSongMetadataForUploadIdentity(supabase, identity);
    assert.equal(first.existing, null);
    inserts.push({ id: "s1", user_id: "user-a", storage_path: identity.storagePath });
    const second = await findExistingSongMetadataForUploadIdentity(supabase, identity);
    assert.equal(second.existing?.id, "s1");
}

await testFirstSaveNoExistingRow();
await testRetrySameIdentity();
await testDifferentPathIndependent();
await testCrossAccountBlocked();
await testLookupErrorSafeFailure();
await testConcurrentDuplicateLogic();
console.log("upload-metadata-idempotency.test.mjs passed");