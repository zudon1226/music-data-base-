/**
 * Home Mixtape detail + playback client helpers and the detail panel wiring.
 * Run: node lib/home-mixtape-playback.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTsJiti } from "./test-ts-jiti.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const jiti = createTsJiti();
const {
    HOME_MIXTAPE_DETAIL_ERROR,
    HOME_MIXTAPE_PLAYBACK_ERROR,
    HOME_MIXTAPE_SIGN_IN_REQUIRED,
    listenableMixtapeTracks,
    loadHomeMixtapeDetail,
    requestHomeMixtapeTrackPlayback,
} = await jiti.import("./home-mixtape-playback.ts");

const TAPE = "00000000-0000-4000-8000-0000000000b1";
const USER = "00000000-0000-4000-8000-0000000000a2";

function jsonResponse(status, body) {
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function apiTrack(id, position, overrides = {}) {
    return {
        id, mixtapeId: TAPE, userId: "owner", position, title: `Track ${id}`, durationSeconds: 120,
        status: "published", moderationState: "clear", storagePath: "", mediaUrl: "", ...overrides,
    };
}

// --- Detail loading ---
{
    const calls = [];
    const fetcher = async (url, init) => {
        calls.push({ url, init });
        return jsonResponse(200, {
            mixtape: { id: TAPE, title: "Night Drive", creatorName: "DJ Owner", status: "published", moderationState: "clear", coverImageUrl: "https://cdn.example.test/c.jpg" },
            tracks: [apiTrack("t2", 2), apiTrack("t1", 1), apiTrack("held", 3, { moderationState: "removed" }), apiTrack("draft", 4, { status: "draft" })],
            canManage: false,
        });
    };
    const detail = await loadHomeMixtapeDetail(fetcher, TAPE);
    assert.equal(detail.error, "");
    assert.equal(detail.mixtape.title, "Night Drive");
    assert.equal(detail.mixtape.coverStoragePath, "");
    assert.deepEqual(detail.tracks.map((track) => track.id), ["t1", "t2"], "published + clear, in position order");
    assert.ok(detail.tracks.every((track) => track.storagePath === "" && track.mediaUrl === ""));
    assert.equal(detail.tracks[0].creatorName, "DJ Owner");
    assert.equal(calls[0].url, `/api/mixtapes/${TAPE}`);
    assert.equal(calls[0].init.requireAuth, false, "public details need no session");

    for (const fetcherCase of [
        async () => jsonResponse(404, { error: "Mixtape not found." }),
        async () => jsonResponse(200, {}),
        async () => { throw new Error("offline"); },
    ]) {
        assert.deepEqual(await loadHomeMixtapeDetail(fetcherCase, TAPE), { mixtape: null, tracks: [], error: HOME_MIXTAPE_DETAIL_ERROR });
    }
    assert.deepEqual(listenableMixtapeTracks([]), []);
}

// --- Playback requests ---
{
    const track = { ...apiTrack("t1", 1), creatorName: "DJ Owner", coverImageUrl: "https://cdn.example.test/c.jpg", mixtapeTitle: "Night Drive", storagePath: "owner/tape/tracks/secret.mp3" };
    const neverCalled = async () => { throw new Error("must not fetch without a user"); };
    assert.deepEqual(await requestHomeMixtapeTrackPlayback(neverCalled, { userId: "", track }), { ok: false, error: HOME_MIXTAPE_SIGN_IN_REQUIRED });

    let request;
    const signedUrl = "https://example.supabase.co/storage/v1/object/sign/mixtapes/owner/tape/tracks/t1.mp3?token=x";
    const ok = await requestHomeMixtapeTrackPlayback(async (url, init) => {
        request = { url, init };
        return jsonResponse(200, { ok: true, signedUrl, track: {} });
    }, { userId: USER, track });
    assert.equal(ok.ok, true);
    assert.equal(ok.song.audio, signedUrl);
    assert.equal(ok.song.audioPath, undefined, "no storage path reaches the player");
    assert.equal(ok.song.id, "t1");
    assert.equal(ok.song.artist, "DJ Owner");
    assert.equal(ok.song.category, "Mixtape");
    assert.equal(ok.song.mixtapeId, TAPE, "mixtapeId marks the song as non-persistable");
    assert.deepEqual(
        await requestHomeMixtapeTrackPlayback(neverCalled, { userId: USER, track: { ...track, mixtapeId: "" } }),
        { ok: false, error: HOME_MIXTAPE_PLAYBACK_ERROR },
        "tracks without a mixtapeId are never handed to the player",
    );
    assert.equal(request.url, "/api/mixtapes/playback");
    assert.equal(request.init.requireAuth, true, "playback goes through the authenticated fetch");
    assert.equal(request.init.method, "POST");
    assert.deepEqual(JSON.parse(request.init.body), { userId: USER, trackId: "t1", action: "signed-url" });
    assert.doesNotMatch(request.init.body, /secret\.mp3/, "client never sends storage paths");

    for (const status of [401, 403]) {
        assert.deepEqual(await requestHomeMixtapeTrackPlayback(async () => jsonResponse(status, {}), { userId: USER, track }), { ok: false, error: HOME_MIXTAPE_SIGN_IN_REQUIRED });
    }
    for (const fetcherCase of [
        async () => jsonResponse(404, { error: "Mixtape track not found." }),
        async () => jsonResponse(200, { signedUrl: "javascript:alert(1)" }),
        async () => jsonResponse(200, { signedUrl: "http://insecure.example.test/a.mp3" }),
        async () => { throw new Error("offline"); },
    ]) {
        assert.deepEqual(await requestHomeMixtapeTrackPlayback(fetcherCase, { userId: USER, track }), { ok: false, error: HOME_MIXTAPE_PLAYBACK_ERROR });
    }
}

// --- Detail panel + shelf wiring ---
{
    const component = readFileSync(path.join(root, "components/mixtapes/home-mixtape-detail.tsx"), "utf8");
    assert.match(component, /data-home-mixtape-detail=/);
    assert.match(component, /data-home-mixtape-detail-loading="true"/);
    assert.match(component, /data-home-mixtape-detail-empty="true"/);
    assert.match(component, /data-home-mixtape-detail-error="true"/);
    assert.match(component, /className="home-mixtape-detail-close"/, "visible Close control");
    assert.match(component, /aria-label=\{`Play \$\{track\.title\}`\}/);
    assert.doesNotMatch(component, /storagePath|storage_path|createSignedUrl/, "panel never handles storage paths");

    const page = readFileSync(path.join(root, "app/page.tsx"), "utf8");
    assert.match(page, /<HomeMixtapeDetail key=\{openHomeMixtape\.id\}/);
    assert.match(page, /className="home-mixtape-open" aria-expanded=\{open\} aria-controls="home-mixtape-detail"/);
    assert.match(page, /fetcher=\{desktopActionFetch\}/, "reuses the existing authenticated fetch pipeline");

    const css = readFileSync(path.join(root, "app/mdb-home-mixtapes.css"), "utf8");
    for (const selector of [".home-mixtape-open", ".home-mixtape-track", ".home-mixtape-detail-close"]) {
        assert.ok(css.includes(selector), `${selector} styled`);
    }
    assert.match(css, /\.home-mixtape-track \{[^}]*min-height: 44px;/);
    assert.match(css, /\.home-mixtape-detail-close \{[^}]*width: 44px;[^}]*height: 44px;/);
    assert.doesNotMatch(css, /\.(app-shell|sidebar|topbar|player|global-player|discovery-card)\b/, "no frozen chrome selectors");
}

console.log("home-mixtape-playback.test.mjs PASS");
