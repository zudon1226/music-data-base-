import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTsJiti } from "./test-ts-jiti.mjs";

const jiti = createTsJiti();
const queue = jiti("./desktop-media-queue.ts");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const VIDEO_ID = "d515c819-e1a1-4332-98f4-bf9c99989fbc";
const SONG_ID = "6f1f4f0e-5b2a-4c1d-9e8f-0a1b2c3d4e5f";
const ISO = "2026-12-14T15:04:05.123456+00:00";

// Real timestamps pass through unchanged (API compatibility with stored rows).
for (const value of [
    ISO,
    "2026-12-14T15:04:05Z",
    "2026-12-14T15:04:05.123Z",
    "2026-12-14 15:04:05+00",
    "2026-12-14T15:04",
    "2026-12-14",
    "  2026-12-14T15:04:05Z  ",
]) {
    assert.equal(queue.toQueueTimestamp(value), value.trim(), `accepts ${value}`);
}

// UI display labels and junk never reach the timestamptz column.
for (const value of [
    "5d ago", "12m ago", "3h ago", "Just now", "Dec 14, 2026", "12/14/2026", "yesterday",
    "2026-02-31", "2026-13-01", "2026-12-14T25:00", "2026-12-14T15:04:05+25:00", "2026-12-14garbage",
    "", "   ", null, undefined, 1734188645000, {}, [],
]) {
    assert.equal(queue.toQueueTimestamp(value), null, `rejects ${JSON.stringify(value)}`);
}

// The reported failure: a catalog video normalized by the page carries uploaded = "5d ago" and no created_at.
const PUBLIC_VIDEO_URL = "https://example.test/storage/v1/object/public/videos/owner/clip.mp4";
const displayOnlyVideo = queue.normalizeVideoToQueueItem({ id: VIDEO_ID, title: "Clip", video_url: PUBLIC_VIDEO_URL, uploaded: "5d ago" });
assert.ok(displayOnlyVideo.item, "video with a playable URL still queues");
assert.equal(displayOnlyVideo.item.createdAt, null, "display label is not used as createdAt");

// A real created_at wins over the display label regardless of key order.
const withCreatedAt = queue.normalizeVideoToQueueItem({ id: VIDEO_ID, video_url: PUBLIC_VIDEO_URL, uploaded: "5d ago", created_at: ISO });
assert.equal(withCreatedAt.item.createdAt, ISO);
const camelCreatedAt = queue.normalizeVideoToQueueItem({ id: VIDEO_ID, video_url: PUBLIC_VIDEO_URL, createdAt: "Just now", created_at: ISO });
assert.equal(camelCreatedAt.item.createdAt, ISO, "a non-timestamp createdAt falls through to created_at");
// Legacy callers that put a real ISO value in `uploaded` keep it.
assert.equal(queue.normalizeVideoToQueueItem({ id: VIDEO_ID, video_url: PUBLIC_VIDEO_URL, uploaded: ISO }).item.createdAt, ISO);

const song = queue.normalizeSongToQueueItem({ id: SONG_ID, title: "Song", audio: "https://example.test/a.mp3", uploaded: "2h ago" });
assert.ok(song.item, "song queues");
assert.equal(song.item.createdAt, null, "song display label is not used as createdAt");
const songWithDate = queue.normalizeSongToQueueItem({ id: SONG_ID, title: "Song", audio: "https://example.test/a.mp3", created_at: ISO });
assert.equal(songWithDate.item.createdAt, ISO);

// Other queue fields and dedupe are unchanged.
assert.equal(displayOnlyVideo.item.mediaType, "video");
assert.equal(displayOnlyVideo.item.title, "Clip");
assert.equal(queue.uniqueMediaQueueItems([displayOnlyVideo.item, withCreatedAt.item]).length, 1);

// Server boundary: every source_created_at write is sanitized, so queues saved by older clients
// (which still hold "5d ago") no longer make PUT /api/media-queue fail with Postgres 22007.
const store = readFileSync(join(root, "lib/media-queue-store.ts"), "utf8");
const writes = store.match(/source_created_at: [^,\n]+/g) || [];
assert.equal(writes.length, 2, "both queue insert paths found");
for (const write of writes) {
    assert.equal(write, "source_created_at: toQueueTimestamp(item.createdAt)");
}
assert.match(store, /import \{\n\s+isMediaQueueItem,\n\s+toQueueTimestamp,/);

console.log("media-queue-timestamp.test.mjs PASS");
