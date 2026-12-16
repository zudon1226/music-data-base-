/**
 * Phase 10R.3 — producer-beat + marketplace/sales catalog private audio delivery.
 * Run: node lib/producer-beat-private-delivery.test.mjs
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
const SONG_ID = "11111111-1111-4111-8111-111111111111";

const catalog = jiti("./catalog-audio-delivery-url.ts");
const beatMeta = jiti("./producer-beat-audio-metadata.ts");
const songPath = jiti("./song-storage-path.ts");

function read(rel) {
    return readFileSync(join(repoRoot, rel), "utf8");
}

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

const legacyPublic = `https://${PROD_REF}.supabase.co/storage/v1/object/public/songs/u/beat.mp3`;

// 1 — valid storage_path on locked ref
withEnv(`https://${PROD_REF}.supabase.co`, () => {
    const url = catalog.buildCatalogAudioApiDeliveryUrl({
        songId: SONG_ID,
        storagePath: "u/beat.mp3",
        audioUrl: "",
    });
    assert.ok(url.startsWith("/api/audio?"));
    assert.ok(url.includes("path=u%2Fbeat.mp3") || url.includes("path=u/beat.mp3"));
    assert.ok(!url.includes("/object/public/songs/"));

    // 2 — missing or non-songs metadata on locked ref
    const missing = catalog.buildCatalogAudioApiDeliveryUrl({
        songId: SONG_ID,
        storagePath: "",
        audioUrl: "https://cdn.example.com/untrusted.mp3",
    });
    assert.equal(missing, "");

    // 8 — no public URL string returned for locked refs (API path only)
    const beatOnlyPublic = catalog.buildBeatCatalogAudioDeliveryUrl({
        songId: SONG_ID,
        storage_path: null,
        audio_url: legacyPublic,
    });
    assert.ok(beatOnlyPublic.startsWith("/api/audio?"));
    assert.ok(!beatOnlyPublic.includes("/object/public/songs/"));

    // 9 — legacy row with usable storage path
    const legacyOk = catalog.buildBeatCatalogAudioDeliveryUrl({
        song_id: SONG_ID,
        storage_path: "u/legacy.mp3",
        audio_url: legacyPublic,
    });
    assert.ok(legacyOk.startsWith("/api/audio?"));
});

// 3–5 — marketplace / sales delivery surfaces (helpers)
withEnv(`https://${STAGING_REF}.supabase.co`, () => {
    const stagingUrl = catalog.buildCatalogAudioApiDeliveryUrl({
        songId: SONG_ID,
        storagePath: "uid/track.mp3",
        audioUrl: legacyPublic,
    });
    assert.ok(stagingUrl.startsWith("/api/audio?"));
    assert.ok(!stagingUrl.includes(legacyPublic));
});

// Non-locked ref may keep explicit https when no storage path
withEnv("https://example.supabase.co", () => {
    const external = catalog.buildCatalogAudioApiDeliveryUrl({
        storagePath: "",
        audioUrl: "https://cdn.example.com/track.mp3",
    });
    assert.equal(external, "https://cdn.example.com/track.mp3");
});

// Producer beat persistence trust
withEnv(`https://${PROD_REF}.supabase.co`, () => {
    const bad = beatMeta.resolveTrustedProducerBeatAudioFields(
        { id: SONG_ID, user_id: "u1", storage_path: null, audio_url: "" },
        { storagePath: "", audioUrl: "https://cdn.example.com/forged.mp3" },
    );
    assert.equal(bad.ok, false);

    const good = beatMeta.resolveTrustedProducerBeatAudioFields(
        { id: SONG_ID, user_id: "u1", storage_path: "u/beat.mp3", audio_url: legacyPublic },
        { storagePath: "u/beat.mp3", audioUrl: legacyPublic },
    );
    assert.equal(good.ok, true);
    assert.equal(good.storage_path, "u/beat.mp3");
    assert.equal(good.audio_url, "");

    const mismatch = beatMeta.resolveTrustedProducerBeatAudioFields(
        { id: SONG_ID, user_id: "u1", storage_path: "u/real.mp3", audio_url: "" },
        { storagePath: "u/wrong.mp3", audioUrl: "" },
    );
    assert.equal(mismatch.ok, false);
});

// 6–7 — `/api/audio` enforces catalog moderation + auth before bytes (sales purchase not in this route)
const audioRoute = read("app/api/audio/route.ts");
assert.ok(audioRoute.includes("resolveAudioPlaybackViewer"));
assert.ok(audioRoute.includes("evaluateSongAudioPlaybackAccess"));
assert.match(audioRoute, /resolveSongAudioStorageDownload\(storagePath\)/);

// Static wiring
const producersRoute = read("app/api/producers/route.ts");
assert.ok(producersRoute.includes("trustedAudio.audio_url"));
assert.ok(producersRoute.includes("trustedAudio.storage_path"));
assert.ok(producersRoute.includes("resolveTrustedProducerBeatAudioFields"));
assert.ok(producersRoute.includes('select("id,user_id,storage_path,audio_url")'));

const salesCatalog = read("lib/sales-catalog.ts");
assert.ok(salesCatalog.includes("buildSalesDownloadApiUrl"));
assert.ok(!salesCatalog.includes("audio_url || storage_path"));
assert.ok(!salesCatalog.includes("buildCatalogAudioApiDeliveryUrl"));

const page = read("app/page.tsx");
assert.ok(page.includes("getMarketplaceDownloadUrl"));
assert.ok(page.includes("buildSalesDownloadApiUrl"));
assert.ok(page.includes("downloadAuthenticatedMediaApiUrl"));
assert.ok(page.includes("isSalesDownloadApiUrl"));
assert.ok(page.includes("isCatalogAudioApiDeliveryUrl"));

const downloadClient = read("lib/catalog-audio-download-client.ts");
assert.ok(downloadClient.includes("readAccessTokenFromSession"));
assert.ok(!downloadClient.includes("service_role"));

// 10 — ringtone path unchanged (independent bucket)
const ringtoneRoute = read("app/api/ringtones/download/[ticket]/route.ts");
assert.ok(ringtoneRoute.includes("RINGTONE_STORAGE_BUCKETS"));
assert.ok(!ringtoneRoute.includes("buildBeatCatalogAudioDeliveryUrl"));

assert.ok(songPath.isPermanentPublicSongStorageUrl(legacyPublic));

console.log("producer-beat-private-delivery.test.mjs PASS");