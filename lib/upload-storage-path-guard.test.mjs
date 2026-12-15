import assert from "node:assert/strict";
import { createTsJiti } from "./test-ts-jiti.mjs";

const jiti = createTsJiti();
const {
    normalizeUploadStoragePath,
    validateUserOwnedStoragePath,
} = jiti("./upload-storage-path-guard.ts");

const userId = "11111111-1111-1111-1111-111111111111";

assert.equal(normalizeUploadStoragePath("  /a/b.mp3 "), "a/b.mp3");

const ok = validateUserOwnedStoragePath(`${userId}/song.mp3`, userId);
assert.equal(ok.ok, true);
if (ok.ok) assert.equal(ok.storagePath, `${userId}/song.mp3`);

const wrongUser = validateUserOwnedStoragePath(`22222222-2222-2222-2222-222222222222/song.mp3`, userId);
assert.equal(wrongUser.ok, false);

console.log("upload-storage-path-guard.test.mjs passed");