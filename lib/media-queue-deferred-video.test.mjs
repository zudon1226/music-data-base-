import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTsJiti } from "./test-ts-jiti.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const jiti = createTsJiti();
const queue = jiti("./desktop-media-queue.ts");
const store = jiti("./media-queue-store.ts");
const deferred = jiti("./video-deferred-signed-playback.ts");

const STAGING_URL = "https://jzlegcbotqfzevtczwhx.supabase.co";
const VIDEO_ID = "d515c819-e1a1-4332-98f4-bf9c99989fbc";
const SONG_ID = "6f1f4f0e-5b2a-4c1d-9e8f-0a1b2c3d4e5f";
const STORAGE_PATH = "owner-0000/clip.mp4";
const SIGNED_URL = `${STAGING_URL}/storage/v1/object/sign/videos/${STORAGE_PATH}?token=test-token-value`;

function withProjectUrl(url, run) {
    const previous = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (url) process.env.NEXT_PUBLIC_SUPABASE_URL = url;
    else delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    try {
        run();
    }
    finally {
        if (previous === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
        else process.env.NEXT_PUBLIC_SUPABASE_URL = previous;
    }
}

// Same row mapping as saveMediaQueue / removeMediaFromAllStoredQueues.
function toRow(item, position) {
    return {
        media_source_id: item.id,
        media_type: item.mediaType,
        position,
        title: item.title,
        artist_name: item.artistName,
        artwork_url: item.artworkUrl,
        playable_url: item.playableUrl,
        storage_path: item.storagePath,
        owner_id: item.ownerId,
        album_id: item.albumId,
        duration_seconds: item.duration,
        source_created_at: queue.toQueueTimestamp(item.createdAt),
    };
}

const catalogVideo = {
    id: VIDEO_ID,
    title: "Private clip",
    creator: "Creator",
    video_url: "",
    videoUrl: "",
    storage_path: `videos/${STORAGE_PATH}`,
    uploaded: "5d ago",
};

withProjectUrl(STAGING_URL, () => {
    // Enqueue: an eligible private video is accepted with an empty URL and a normalized storage path.
    const normalized = queue.normalizeVideoToQueueItem(catalogVideo);
    assert.equal(normalized.error, null);
    assert.ok(normalized.item, "eligible private video is queueable");
    assert.equal(normalized.item.mediaType, "video");
    assert.equal(normalized.item.playableUrl, "");
    assert.equal(normalized.item.storagePath, STORAGE_PATH);
    assert.equal(normalized.item.createdAt, null);
    const video = normalized.item;

    const song = queue.normalizeSongToQueueItem({ id: SONG_ID, title: "Song", audioPath: "owner-0000/song.mp3" }).item;
    assert.ok(song);

    // Client validation and enqueue.
    assert.equal(queue.isMediaQueueItem(video), true);
    const enqueued = queue.enqueueMedia([song], video);
    assert.equal(enqueued.added, true);
    assert.deepEqual(enqueued.items.map((item) => item.id), [SONG_ID, VIDEO_ID]);

    // PUT body (JSON) -> route validation.
    const putBody = JSON.parse(JSON.stringify({ items: enqueued.items }));
    const incoming = queue.uniqueMediaQueueItems(putBody.items);
    assert.deepEqual(incoming.map((item) => `${item.mediaType}:${item.id}`), [`song:${SONG_ID}`, `video:${VIDEO_ID}`]);

    // Save -> read-back -> client hydrate (twice, as two reloads).
    let current = incoming;
    for (let reload = 1; reload <= 2; reload += 1) {
        const rows = current.map((item, position) => toRow(item, position));
        assert.equal(rows[1].playable_url, "", "no URL is stored for the deferred video");
        assert.equal(rows[1].storage_path, STORAGE_PATH);
        const readBack = queue.uniqueMediaQueueItems(rows.map((row) => store.rowToItem(row)).filter(Boolean));
        const hydrated = queue.uniqueMediaQueueItems(JSON.parse(JSON.stringify(readBack)));
        assert.deepEqual(hydrated.map((item) => `${item.mediaType}:${item.id}`), [`song:${SONG_ID}`, `video:${VIDEO_ID}`], `reload ${reload}`);
        current = hydrated;
    }

    // localStorage revive path re-normalizes the stored item.
    const revived = queue.normalizeVideoToQueueItem(JSON.parse(JSON.stringify(video)));
    assert.ok(revived.item);
    assert.equal(revived.item.playableUrl, "");

    // Queue playback uses the existing deferred signed-playback plan.
    const fromQueue = { id: video.id, storagePath: video.storagePath, videoUrl: video.playableUrl };
    assert.deepEqual(
        deferred.planVideoPlayStart(fromQueue.videoUrl, deferred.isDeferredSignedCatalogPlaybackEligible(fromQueue, { signedPlaybackEnabled: true, isPodcastEpisode: false })),
        { kind: "deferred-signed" },
    );

    // A signed URL is never kept: not from enqueue, not from a PUT body, not from a stored row.
    const fromSigned = queue.normalizeVideoToQueueItem({ ...catalogVideo, video_url: SIGNED_URL, playableUrl: SIGNED_URL });
    assert.ok(fromSigned.item);
    assert.equal(fromSigned.item.playableUrl, "");
    const signedBody = queue.uniqueMediaQueueItems([{ ...video, playableUrl: SIGNED_URL, videoUrl: SIGNED_URL }]);
    assert.equal(signedBody.length, 1);
    assert.equal(signedBody[0].playableUrl, "");
    assert.equal(JSON.stringify(signedBody).includes("token="), false);
    const signedRow = store.rowToItem({ ...toRow(video, 0), playable_url: SIGNED_URL });
    assert.ok(signedRow);
    assert.equal(signedRow.playableUrl, "");
    assert.equal(queue.isMediaQueueItem({ ...video, playableUrl: SIGNED_URL }), false, "type guard rejects an unsanitized signed URL");

    // A song carrying a signed URL falls back to the stable audio proxy instead of being kept or dropped.
    const signedSong = queue.uniqueMediaQueueItems([{ ...song, playableUrl: `${STAGING_URL}/storage/v1/object/sign/songs/owner-0000/song.mp3?token=t` }]);
    assert.equal(signedSong.length, 1);
    assert.match(signedSong[0].playableUrl, /^\/api\/audio\?path=/);

    // Ineligible videos are still rejected.
    const ineligible = [
        ["no storage path", { ...catalogVideo, storage_path: "" }],
        ["non-UUID id", { ...catalogVideo, id: "demo-video-1" }],
        ["podcast episode", { ...catalogVideo, podcastId: "p1", episodeType: "video" }],
        ["upload API URL only", { ...catalogVideo, storage_path: "", video_url: "/api/video-upload?x=1" }],
    ];
    for (const [label, input] of ineligible) {
        const result = queue.normalizeVideoToQueueItem(input);
        assert.equal(result.item, null, label);
        assert.equal(result.error, "This video has no playable URL and cannot be queued.", label);
    }
    assert.equal(queue.normalizeVideoToQueueItem({ ...catalogVideo, id: "" }).item, null, "missing id");
    assert.equal(queue.isMediaQueueItem({ ...video, storagePath: null }), false);
    assert.equal(queue.isMediaQueueItem({ ...video, mediaType: "song" }), false, "URL-less songs stay invalid");
    assert.equal(queue.isMediaQueueItem({ ...video, mediaType: "podcast" }), false);
    assert.equal(store.rowToItem({ ...toRow(video, 0), storage_path: null }), null);
});

// Projects without signed playback keep the old rule: a URL-less video is not a queue item.
// (Building URLs for an unknown project throws in supabase-config, so only the gate and the guard are exercised.)
const urlLessVideo = { id: VIDEO_ID, mediaType: "video", playableUrl: "", storagePath: STORAGE_PATH };
for (const url of ["https://otherprojectref0000.supabase.co", ""]) {
    withProjectUrl(url, () => {
        assert.equal(queue.isDeferredSignedVideoQueueCandidate(urlLessVideo), false, `signed playback off (${url || "unset"})`);
        assert.equal(queue.isMediaQueueItem(urlLessVideo), false);
        assert.equal(queue.uniqueMediaQueueItems([urlLessVideo]).length, 0);
    });
}

// Videos with a durable URL behave as before.
withProjectUrl(STAGING_URL, () => {
    const publicVideo = queue.normalizeVideoToQueueItem({ ...catalogVideo, video_url: "https://cdn.example.test/clip.mp4" });
    assert.ok(publicVideo.item);
    assert.equal(publicVideo.item.playableUrl, "https://cdn.example.test/clip.mp4");
});

// Wiring: the store sanitizes rows, the route validates through uniqueMediaQueueItems,
// and queue playback hands the storage path to playVideo, which plans deferred signed playback.
const storeSource = readFileSync(join(root, "lib/media-queue-store.ts"), "utf8");
assert.match(storeSource, /const sanitized = withoutSignedQueueUrls\(item\);\s*return isMediaQueueItem\(sanitized\) \? sanitized : null;/);
const routeSource = readFileSync(join(root, "app/api/media-queue/route.ts"), "utf8");
assert.match(routeSource, /const incoming = uniqueMediaQueueItems\(/);
const page = readFileSync(join(root, "app/page.tsx"), "utf8");
const playQueued = page.slice(page.indexOf("function playQueuedMediaItem("), page.indexOf("function getPlaybackList("));
assert.match(playQueued, /storagePath: item\.storagePath \|\| normalized\.storagePath/);
assert.match(playQueued, /playVideo\(video, "Shared Queue"\)/);
assert.match(page, /const playStart = planVideoPlayStart\(videoUrl, isDeferredSignedCatalogPlaybackEligible\(playableVideo, \{/);
// verify:podcasts (Phase 2F) forbids any podcast reference in the queue module; the exclusion lives in the eligibility module.
assert.doesNotMatch(readFileSync(join(root, "lib/desktop-media-queue.ts"), "utf8"), /podcast/);

console.log("media-queue-deferred-video.test.mjs PASS");
