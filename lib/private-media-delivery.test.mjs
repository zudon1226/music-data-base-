/**
 * Private songs/videos delivery regression (locked staging + Production refs).
 * Run: node lib/private-media-delivery.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const jiti = require("jiti")(import.meta.url);
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const STAGING_REF = "jzlegcbotqfzevtczwhx";
const PROD_REF = "aehuszoadgqtbkxsliyy";

const songPolicy = jiti("./song-private-bucket-policy.ts");
const videoPolicy = jiti("./video-private-bucket-policy.ts");
const canonical = jiti("./canonical-video.ts");
const queue = jiti("./desktop-media-queue.ts");
const songPath = jiti("./song-storage-path.ts");

function withEnv(url, fn) {
    const prev = process.env.NEXT_PUBLIC_SUPABASE_URL;
    process.env.NEXT_PUBLIC_SUPABASE_URL = url;
    try {
        fn();
    }
    finally {
        if (prev === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
        else process.env.NEXT_PUBLIC_SUPABASE_URL = prev;
    }
}

function read(rel) {
    return readFileSync(join(repoRoot, rel), "utf8");
}

withEnv(`https://${PROD_REF}.supabase.co`, () => {
    assert.equal(songPolicy.isPrivateSongsBucketPlaybackRequired(), true);
    assert.equal(videoPolicy.isPrivateVideosBucketPlaybackRequired(), true);
    assert.equal(songPolicy.resolvePersistedAudioUrlForUpload("uid/track.mp3", "https://example/public"), "");

    const songQueue = queue.resolveSongPlayableUrl({
        id: "00000000-0000-4000-8000-000000000001",
        storage_path: "uid/track.mp3",
    });
    assert.ok(songQueue.playableUrl.startsWith("/api/audio?"));
    assert.ok(!songQueue.playableUrl.includes("/object/public/songs/"));

    const legacySong = queue.resolveSongPlayableUrl({
        audio_url: `https://${PROD_REF}.supabase.co/storage/v1/object/public/songs/uid/legacy.mp3`,
        storage_path: "uid/legacy.mp3",
    });
    assert.ok(legacySong.playableUrl.startsWith("/api/audio?"));

    const videoQueue = queue.resolveVideoPlayableUrl({
        storage_path: "uid/clip.mp4",
        video_url: `https://${PROD_REF}.supabase.co/storage/v1/object/public/videos/uid/clip.mp4`,
    });
    assert.equal(videoQueue.playableUrl, "");
    assert.equal(videoQueue.storagePath, "uid/clip.mp4");

    assert.equal(
        canonical.getVideoPlaybackUrl({
            video_url: `https://${PROD_REF}.supabase.co/storage/v1/object/public/videos/u/a.mp4`,
            storage_path: "u/a.mp4",
        }),
        "",
    );
});

const audioRoute = read("app/api/audio/route.ts");
const songStorageDownload = read("lib/song-audio-storage-download.ts");
const desktopQueue = read("lib/desktop-media-queue.ts");
assert.ok(songStorageDownload.includes("isPrivateSongsBucketPlaybackRequired"));
assert.ok(
    songStorageDownload.includes("download(normalizedPath)") &&
        songStorageDownload.includes("!isPrivateSongsBucketPlaybackRequired()"),
    "songs bytes: service-role download first; HTTP /object/public/ only when bucket not private",
);
assert.ok(!audioRoute.includes("fetchPublicSongBlob"));
assert.match(audioRoute, /resolveSongAudioStorageDownload/);
assert.ok(audioRoute.includes("evaluateSongAudioPlaybackAccess"));
assert.ok(desktopQueue.includes("isPrivateSongsBucketPlaybackRequired"));
assert.ok(desktopQueue.includes("isPrivateVideosBucketPlaybackRequired"));
assert.ok(
    desktopQueue.includes("`/api/audio?${params.toString()}`"),
    "queue song playback uses same-origin /api/audio when private",
);

const ringtoneTicket = read("app/api/ringtones/download/[ticket]/route.ts");
assert.ok(ringtoneTicket.includes("RINGTONE_STORAGE_BUCKETS"));
assert.ok(!ringtoneTicket.includes('.from("songs")'));
assert.ok(!ringtoneTicket.includes('.from("videos")'));

const playbackRoute = read("app/api/videos/[id]/playback/route.ts");
assert.ok(playbackRoute.includes("createSignedUrl"));
assert.ok(playbackRoute.includes("evaluateVideoSignedPlaybackAccess"));

assert.ok(songPath.isPermanentPublicSongStorageUrl(
    `https://${PROD_REF}.supabase.co/storage/v1/object/public/songs/a/b.mp3`,
));

console.log("private-media-delivery.test.mjs PASS");