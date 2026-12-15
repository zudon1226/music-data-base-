/**
 * Public URL + upload-lock host selection (synthetic JWTs only).
 * Run: node lib/supabase-runtime-public-urls.test.mjs
 * Requires WIP in lib/song-storage-path, lib/desktop-media-queue, lib/upload-lock-server (readSupabaseProjectUrl).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTsJiti } from "./test-ts-jiti.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const jiti = createTsJiti();
const {
    MDB_SUPABASE_BROWSER_IDENTITY_PREVIEW_STAGING,
    PREVIEW_STAGING_SUPABASE_PROJECT_REF,
    readSupabaseProjectUrl,
    resolveSupabaseStorageUploadUrl,
    SUPABASE_PROJECT_REF,
} = jiti("./supabase-config.ts");
const { buildSongPublicUrl } = jiti("./song-storage-path.ts");
const { resolveSongPlayableUrl } = jiti("./desktop-media-queue.ts");
const { buildVideoPublicStorageUrl } = jiti("./supabase-storage-upload.ts");

const STAGING_REF = PREVIEW_STAGING_SUPABASE_PROJECT_REF;
const PROD_REF = SUPABASE_PROJECT_REF;
const stagingUrl = `https://${STAGING_REF}.supabase.co`;
const productionUrl = `https://${PROD_REF}.supabase.co`;

function b64url(value) {
    return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function fakeLegacyJwt({ ref, role }) {
    const header = b64url({ alg: "HS256", typ: "JWT" });
    const payload = b64url({ ...(ref ? { ref } : {}), role, iss: "supabase" });
    return `${header}.${payload}.synthetic-signature`;
}

const stagingAnon = fakeLegacyJwt({ ref: STAGING_REF, role: "anon" });
const stagingService = fakeLegacyJwt({ ref: STAGING_REF, role: "service_role" });
const productionAnon = fakeLegacyJwt({ ref: PROD_REF, role: "anon" });
const productionService = fakeLegacyJwt({ ref: PROD_REF, role: "service_role" });

const previous = { ...process.env };

function hostFromUrl(url) {
    return new URL(url).hostname.replace(/\.supabase\.co$/, "");
}

function setEnv(overrides) {
    const keys = [
        "VERCEL_ENV",
        "VERCEL",
        "MDB_PREVIEW_SUPABASE_ENABLED",
        "NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED",
        "NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY",
        "MDB_LOCAL_SUPABASE_STAGING",
        "NEXT_PUBLIC_SUPABASE_URL",
        "NEXT_PUBLIC_SUPABASE_ANON_KEY",
        "SUPABASE_SERVICE_ROLE_KEY",
    ];
    for (const key of keys) delete process.env[key];
    const merged = {
        vercelEnv: undefined,
        previewFlag: undefined,
        publicPreviewFlag: undefined,
        browserIdentity: undefined,
        localStaging: undefined,
        url: undefined,
        anon: undefined,
        service: undefined,
        ...overrides,
    };
    if (merged.vercelEnv !== undefined) process.env.VERCEL_ENV = merged.vercelEnv;
    if (merged.previewFlag !== undefined) process.env.MDB_PREVIEW_SUPABASE_ENABLED = merged.previewFlag;
    if (merged.publicPreviewFlag !== undefined) {
        process.env.NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED = merged.publicPreviewFlag;
    }
    if (merged.browserIdentity !== undefined) {
        process.env.NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY = merged.browserIdentity;
    }
    if (merged.localStaging !== undefined) process.env.MDB_LOCAL_SUPABASE_STAGING = merged.localStaging;
    if (merged.url !== undefined) process.env.NEXT_PUBLIC_SUPABASE_URL = merged.url;
    if (merged.anon !== undefined) process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = merged.anon;
    if (merged.service !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = merged.service;
}

function assertNoProductionHost(url) {
    assert.ok(!url.includes(`${PROD_REF}.supabase.co`), `unexpected production host in ${url}`);
}

try {
  // --- 1. Production default ---
    setEnv({ anon: productionAnon, service: productionService });
    const prodSongUrl = buildSongPublicUrl("artist/song.mp3");
    assert.equal(hostFromUrl(prodSongUrl), PROD_REF);
    assert.equal(hostFromUrl(readSupabaseProjectUrl()), PROD_REF);

    const prodQueue = resolveSongPlayableUrl({ storage_path: "artist/track.mp3" });
    assert.ok(prodQueue.playableUrl.includes(`${PROD_REF}.supabase.co`));

    const prodVideoUrl = buildVideoPublicStorageUrl("creator/clip.mp4");
    assert.equal(hostFromUrl(prodVideoUrl), PROD_REF);

    // --- 2. Valid staging ---
    setEnv({
        vercelEnv: "preview",
        previewFlag: "1",
        publicPreviewFlag: "1",
        browserIdentity: MDB_SUPABASE_BROWSER_IDENTITY_PREVIEW_STAGING,
        url: stagingUrl,
        anon: stagingAnon,
        service: stagingService,
    });
    const stagingSongUrl = buildSongPublicUrl("artist/song.mp3");
    assert.equal(hostFromUrl(stagingSongUrl), STAGING_REF);
    assertNoProductionHost(stagingSongUrl);
    assert.equal(hostFromUrl(readSupabaseProjectUrl()), STAGING_REF);
    assert.ok(resolveSupabaseStorageUploadUrl().includes(`${STAGING_REF}.storage.supabase.co`));

    const stagingQueue = resolveSongPlayableUrl({ storage_path: "artist/track.mp3" });
    assertNoProductionHost(stagingQueue.playableUrl);
    assert.equal(hostFromUrl(stagingQueue.playableUrl), STAGING_REF);

    const stagingVideoUrl = buildVideoPublicStorageUrl("creator/clip.mp4");
    assertNoProductionHost(stagingVideoUrl);
    assert.equal(hostFromUrl(stagingVideoUrl), STAGING_REF);

    // --- 3. Upload-lock auth client uses same URL as readSupabaseProjectUrl ---
    assert.equal(readSupabaseProjectUrl(), stagingUrl);

    // --- 6. Mismatched staging URL + production anon ---
    setEnv({
        vercelEnv: "preview",
        previewFlag: "1",
        publicPreviewFlag: "1",
        browserIdentity: MDB_SUPABASE_BROWSER_IDENTITY_PREVIEW_STAGING,
        url: stagingUrl,
        anon: productionAnon,
        service: stagingService,
    });
    assert.throws(() => readSupabaseProjectUrl(), /NEXT_PUBLIC_SUPABASE_ANON_KEY is for Supabase project/);

    setEnv({
        vercelEnv: "preview",
        previewFlag: "1",
        publicPreviewFlag: "1",
        url: stagingUrl,
        anon: stagingAnon,
        service: productionService,
    });
    assert.throws(() => readSupabaseProjectUrl(), /SUPABASE_SERVICE_ROLE_KEY is for Supabase project/);

    const mustNotReadPublicSupabaseUrl = [
        "app/api/upload-video/route.ts",
        "app/api/songs/[id]/route.ts",
        "app/api/videos/repair-urls/route.ts",
        "app/api/playlist-songs/route.ts",
        "app/api/platform/storage-cleanup/route.ts",
    ];
    const mustUseSharedServerSupabase = [
        ...mustNotReadPublicSupabaseUrl,
    ];
    const mustUseSharedLibraryClient = [
        "app/api/albums/route.ts",
        "app/api/albums/create/route.ts",
        "app/api/albums/items/route.ts",
        "app/api/song-likes/route.ts",
        "app/api/artist-follows/route.ts",
    ];
    for (const rel of mustNotReadPublicSupabaseUrl) {
        const src = readFileSync(join(repoRoot, rel), "utf8");
        assert.ok(
            !src.includes("process.env.NEXT_PUBLIC_SUPABASE_URL"),
            `${rel} must not read NEXT_PUBLIC_SUPABASE_URL directly (use readSupabaseProjectUrl / server-supabase)`,
        );
    }
    for (const rel of mustUseSharedServerSupabase) {
        const src = readFileSync(join(repoRoot, rel), "utf8");
        assert.ok(
            src.includes('from "@/lib/server-supabase"') || src.includes("from '@/lib/server-supabase'"),
            `${rel} must import shared server-supabase client factory`,
        );
        assert.ok(
            !src.includes('from "@supabase/supabase-js"'),
            `${rel} must not construct ad-hoc Supabase clients`,
        );
    }
    for (const rel of mustUseSharedLibraryClient) {
        const src = readFileSync(join(repoRoot, rel), "utf8");
        assert.ok(
            src.includes("getSupabaseLibraryClient"),
            `${rel} must use getSupabaseLibraryClient for runtime URL + library key selection`,
        );
        assert.ok(
            !src.includes("process.env.NEXT_PUBLIC_SUPABASE_URL"),
            `${rel} must not read NEXT_PUBLIC_SUPABASE_URL directly`,
        );
    }
}
finally {
    for (const key of Object.keys(process.env)) {
        if (!(key in previous)) delete process.env[key];
    }
    Object.assign(process.env, previous);
}

console.log("supabase-runtime-public-urls tests passed.");