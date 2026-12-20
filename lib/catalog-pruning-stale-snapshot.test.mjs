import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTsJiti } from "./test-ts-jiti.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const refs = createTsJiti()("./orphan-media-refs.ts");

const SONG = "11111111-1111-4111-8111-111111111111";
const DELETED_SONG = "22222222-2222-4222-8222-222222222222";
const VIDEO = "33333333-3333-4333-8333-333333333333";
const DELETED_VIDEO = "44444444-4444-4444-8444-444444444444";
const ALBUM = "55555555-5555-4555-8555-555555555555";
const DELETED_ALBUM = "66666666-6666-4666-8666-666666666666";
const PODCAST = "77777777-7777-4777-8777-777777777777";
const DEFAULT_SONG = "demo-song-1";

const songs = [{ id: SONG }, { id: DEFAULT_SONG }];
const videos = [{ id: VIDEO }];
const albums = [{ id: ALBUM }];

const recent = () => [
    { itemType: "song", itemId: SONG, songId: SONG, song: { id: SONG, title: "Song snapshot" } },
    { itemType: "song", itemId: DELETED_SONG, songId: DELETED_SONG, song: { id: DELETED_SONG } },
    { itemType: "video", itemId: VIDEO, video: { id: VIDEO, title: "Video snapshot" } },
    { itemType: "video", itemId: DELETED_VIDEO, video: { id: DELETED_VIDEO } },
    { itemType: "album", itemId: ALBUM, album: { id: ALBUM } },
    { itemType: "album", itemId: DELETED_ALBUM, album: { id: DELETED_ALBUM } },
    { itemType: "podcast", itemId: PODCAST, podcast: { id: PODCAST } },
];
const playlist = () => [{ id: "p1", name: "Mixed", songIds: [SONG, DELETED_SONG, SONG], videoIds: [VIDEO, DELETED_VIDEO] }];
const ids = (entries) => entries.map((entry) => `${entry.itemType}:${entry.itemId}`);

// What each catalog loader now builds: only its own, freshly loaded media type.
const songLoader = refs.buildPartialCatalogIdSets({ songs });
const videoLoader = refs.buildPartialCatalogIdSets({ videos });
const albumLoader = refs.buildPartialCatalogIdSets({ albums });
const nothingLoaded = refs.buildPartialCatalogIdSets({});
const allLoaded = refs.buildPartialCatalogIdSets({ songs, videos, albums });
assert.deepEqual([songLoader.videoIds, songLoader.albumIds, videoLoader.songIds, nothingLoaded.songIds], [null, null, null, null]);

// Contrast: the old loaders built a full catalog from stale lists (startup songs = defaults, videos = albums = []).
const staleVideoLoader = refs.buildCatalogIdSets([{ id: DEFAULT_SONG }], videos, []);
assert.deepEqual(ids(refs.pruneOrphanRecentEntries(recent(), staleVideoLoader)), [`video:${VIDEO}`, `podcast:${PODCAST}`], "old behaviour wiped songs and albums");
assert.deepEqual(refs.pruneOrphanPlaylists(playlist(), staleVideoLoader)[0].songIds, [], "old behaviour wiped playlist songs");

// Songs (and albums) survive a video catalog refresh; only deleted videos are pruned.
assert.deepEqual(ids(refs.pruneOrphanRecentEntries(recent(), videoLoader)), [
    `song:${SONG}`, `song:${DELETED_SONG}`, `video:${VIDEO}`, `album:${ALBUM}`, `album:${DELETED_ALBUM}`, `podcast:${PODCAST}`,
]);
assert.deepEqual(refs.pruneOrphanPlaylists(playlist(), videoLoader)[0], { id: "p1", name: "Mixed", songIds: [SONG, DELETED_SONG], videoIds: [VIDEO] });

// Videos (and albums) survive a song catalog refresh; only deleted songs are pruned.
assert.deepEqual(ids(refs.pruneOrphanRecentEntries(recent(), songLoader)), [
    `song:${SONG}`, `video:${VIDEO}`, `video:${DELETED_VIDEO}`, `album:${ALBUM}`, `album:${DELETED_ALBUM}`, `podcast:${PODCAST}`,
]);
assert.deepEqual(refs.pruneOrphanPlaylists(playlist(), songLoader)[0], { id: "p1", name: "Mixed", songIds: [SONG], videoIds: [VIDEO, DELETED_VIDEO] });

// The album loader prunes albums only.
assert.deepEqual(ids(refs.pruneOrphanRecentEntries(recent(), albumLoader)), [
    `song:${SONG}`, `song:${DELETED_SONG}`, `video:${VIDEO}`, `video:${DELETED_VIDEO}`, `album:${ALBUM}`, `podcast:${PODCAST}`,
]);

// Mixed records survive the three loaders in any order; once all have run, every genuinely deleted record is gone.
for (const order of [[songLoader, videoLoader, albumLoader], [videoLoader, albumLoader, songLoader], [albumLoader, songLoader, videoLoader]]) {
    let entries = recent();
    let lists = playlist();
    for (const catalog of order) {
        entries = refs.pruneOrphanRecentEntries(entries, catalog);
        lists = refs.pruneOrphanPlaylists(lists, catalog);
    }
    assert.deepEqual(ids(entries), [`song:${SONG}`, `video:${VIDEO}`, `album:${ALBUM}`, `podcast:${PODCAST}`]);
    assert.deepEqual(lists[0].songIds, [SONG]);
    assert.deepEqual(lists[0].videoIds, [VIDEO]);
}
assert.deepEqual(ids(refs.pruneOrphanRecentEntries(recent(), allLoaded)), [`song:${SONG}`, `video:${VIDEO}`, `album:${ALBUM}`, `podcast:${PODCAST}`]);

// Before any catalog has loaded nothing is deleted, and existing snapshots are kept as they are.
const untouched = refs.pruneOrphanRecentEntries(recent(), nothingLoaded);
assert.deepEqual(ids(untouched), ids(recent()));
assert.equal(untouched[0].song.title, "Song snapshot");
assert.equal(untouched[2].video.title, "Video snapshot");
assert.deepEqual(refs.pruneOrphanPlaylists(playlist(), nothingLoaded)[0].songIds, [SONG, DELETED_SONG], "deduplicated only");
// A loaded catalog still replaces the snapshot of its own type with the catalog reference.
assert.deepEqual(refs.pruneOrphanRecentEntries(recent(), songLoader)[0].song, { id: SONG, title: "Song snapshot" });
assert.equal(refs.pruneOrphanRecentEntries([{ itemType: "song", itemId: SONG, songId: SONG }], songLoader)[0].song.id, SONG);

// pruneOrphanIdList: null keeps (deduplicated), a set prunes.
assert.deepEqual(refs.pruneOrphanIdList([SONG, SONG, DELETED_SONG, ""], null), [SONG, DELETED_SONG]);
assert.deepEqual(refs.pruneOrphanIdList([SONG, DELETED_SONG], new Set([SONG])), [SONG]);

// page.tsx wiring.
const page = readFileSync(join(root, "app/page.tsx"), "utf8");
function body(signature) {
    const start = page.indexOf(signature);
    assert.ok(start >= 0, signature);
    let index = page.indexOf("{", page.indexOf(")", start));
    for (let depth = 0; index < page.length; index += 1) {
        if (page[index] === "{") depth += 1;
        else if (page[index] === "}" && --depth === 0) return page.slice(start, index + 1);
    }
    throw new Error(signature);
}
const songLoaderSource = body("async function reloadSongLibraryFromSupabase(");
assert.match(songLoaderSource, /loadedCatalogsRef\.current = \{ \.\.\.loadedCatalogsRef\.current, songs: nextSongs \};/);
assert.match(songLoaderSource, /buildPartialCatalogIdSets\(\{ songs: nextSongs \}\)/);
assert.match(songLoaderSource, /normalizeRecentForSongs\(previous, nextSongs, null, null\)/);
const videoLoaderSource = body("async function reloadVideoLibraryFromSupabase(");
assert.match(videoLoaderSource, /loadedCatalogsRef\.current = \{ \.\.\.loadedCatalogsRef\.current, videos: databaseVideos \};/);
assert.match(videoLoaderSource, /buildPartialCatalogIdSets\(\{ videos: databaseVideos \}\)/);
assert.match(videoLoaderSource, /normalizeRecentForSongs\(previous, null, databaseVideos, null\)/);
const albumLoaderSource = body("async function reloadAlbumsFromSupabase(");
assert.match(albumLoaderSource, /loadedCatalogsRef\.current = \{ \.\.\.loadedCatalogsRef\.current, albums: catalogAlbums \};/);
assert.match(albumLoaderSource, /normalizeRecentForSongs\(previous, null, null, catalogAlbums\)/);
assert.match(body("async function reloadPlaylistsFromSupabase("), /const catalog = buildPartialCatalogIdSets\(loadedCatalogsRef\.current\);/);
assert.match(body("async function reloadSongLikesFromSupabase("), /const catalog = buildPartialCatalogIdSets\(loadedCatalogsRef\.current\);/);
assert.match(page, /availableSongs: Song\[\] \| null = loadedCatalogsRef\.current\.songs,/);
assert.match(page, /normalizeRecentForSongs\(savedRecent, null, null, null\)/);
assert.match(page, /normalizePlaylistsForSongs\(savedPlaylists, null, null\)/);
assert.match(page, /normalizeRecentForSongs\(previous, loaded\.songs \? audioSongs : null, loaded\.videos \? albumVideoPool : null, loaded\.albums \? resolvedAlbums : null\)/);
assert.doesNotMatch(page, /buildCatalogIdSets\(/, "no full catalog built from component state");
const normalizeRecent = body("function normalizeRecentForSongs(");
assert.match(normalizeRecent, /if \(itemType === "video"\) return videoMap \? Boolean\(entry\.video\) : true;/);
assert.match(normalizeRecent, /if \(itemType === "album"\) return albumMap \? Boolean\(entry\.album\) : true;/);
assert.match(normalizeRecent, /return songMap \? Boolean\(entry\.song\) : true;/);

console.log("catalog-pruning-stale-snapshot.test.mjs PASS");
