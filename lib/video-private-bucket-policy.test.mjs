import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const jiti = require("jiti")(import.meta.url);

const policy = jiti("./video-private-bucket-policy.ts");
const storageUpload = jiti("./supabase-storage-upload.ts");
const canonical = jiti("./canonical-video.ts");

const STAGING_REF = "jzlegcbotqfzevtczwhx";
const PROD_REF = "aehuszoadgqtbkxsliyy";

function withEnv(url, fn) {
    const prev = process.env.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_URL = url;
    try {
        fn();
    }
    finally {
        if (prev === undefined) {
            delete process.env.NEXT_PUBLIC_SUPABASE_URL;
        }
        else {
            process.env.NEXT_PUBLIC_SUPABASE_URL = prev;
        }
    }
}

withEnv(`https://${STAGING_REF}.supabase.co`, () => {
    assert.equal(policy.isPrivateVideosBucketPlaybackRequired(), true);
    assert.equal(policy.maySynthesizePublicPlaybackUrlFromStoragePath(), false);
    assert.equal(storageUpload.buildPersistedVideoUrlForUpload("user-id/file.mp4"), "");
    assert.equal(
        canonical.getVideoPlaybackUrl({
            storage_path: "user-id/file.mp4",
            video_url: "",
        }),
        "",
    );
    assert.equal(
        canonical.getVideoPlaybackUrl({
            storage_path: "user-id/file.mp4",
            video_url: `https://${STAGING_REF}.supabase.co/storage/v1/object/public/videos/user-id/file.mp4`,
        }).includes("/object/public/videos/"),
        true,
    );
});

withEnv(`https://${PROD_REF}.supabase.co`, () => {
    assert.equal(policy.isPrivateVideosBucketPlaybackRequired(), true);
    assert.equal(policy.maySynthesizePublicPlaybackUrlFromStoragePath(), false);
    assert.equal(storageUpload.buildPersistedVideoUrlForUpload("user-id/file.mp4"), "");
    assert.equal(
        canonical.getVideoPlaybackUrl({
            storage_path: "user-id/file.mp4",
            video_url: "",
        }),
        "",
    );
    assert.equal(
        canonical.getVideoPlaybackUrl({
            storage_path: "user-id/file.mp4",
            video_url: `https://${PROD_REF}.supabase.co/storage/v1/object/public/videos/user-id/file.mp4`,
        }).includes("/object/public/videos/"),
        true,
    );
});

console.log("video-private-bucket-policy.test.mjs PASS");