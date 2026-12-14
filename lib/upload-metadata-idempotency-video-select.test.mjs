import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findExistingVideoMetadataForUploadIdentity, buildUploadOperationIdentity } from "./upload-metadata-idempotency.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = readFileSync(join(root, "lib/upload-metadata-idempotency.ts"), "utf8");
const videoSelectMatch = source.match(/const VIDEO_IDEMPOTENT_SELECT = \[([\s\S]*?)\]\.join/);
assert.ok(videoSelectMatch);
assert.doesNotMatch(videoSelectMatch[0], /cover_url/);

let capturedColumns = "";
const mock = {
    from(table) {
        assert.equal(table, "videos");
        return {
            select(columns) {
                capturedColumns = columns;
                return {
                    eq() {
                        return {
                            async maybeSingle() {
                                return { data: { id: "v1", user_id: "u1", storage_path: "u1/x.mp4" }, error: null };
                            },
                        };
                    },
                };
            },
        };
    },
};

const result = await findExistingVideoMetadataForUploadIdentity(
    mock,
    buildUploadOperationIdentity("u1", "u1/x.mp4"),
);
assert.equal(result.ok, true);
assert.equal(result.existing?.id, "v1");
assert.doesNotMatch(capturedColumns, /cover_url/);
assert.match(capturedColumns, /storage_path/);

console.log("upload-metadata-idempotency-video-select.test.mjs PASS");