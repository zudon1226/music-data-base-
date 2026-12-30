import assert from "node:assert/strict";
import {
    BEAT_UPLOAD_GENRE_OPTIONS,
    buildUploadGenreOptionList,
    filterMarketplaceGenreOptions,
    isNonGenreMetadataToken,
} from "./upload-music-genres.ts";

assert.equal(isNonGenreMetadataToken("Producers"), true);
assert.equal(isNonGenreMetadataToken("Hip Hop"), false);
assert.ok(!BEAT_UPLOAD_GENRE_OPTIONS.includes("Artists"));

const genres = buildUploadGenreOptionList(["Beats", "Custom Genre"], BEAT_UPLOAD_GENRE_OPTIONS);
assert.ok(genres.includes("Custom Genre"));
assert.ok(!genres.includes("Beats"));

const marketplace = filterMarketplaceGenreOptions(["All Genres", "Hip Hop", "Artists", "Producers"]);
assert.deepEqual(marketplace, ["All Genres", "Hip Hop"]);

console.log("upload-music-genres.test.mjs: PASS");