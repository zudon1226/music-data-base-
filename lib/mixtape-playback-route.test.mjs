/**
 * Mixtape detail + playback routes against an in-memory Supabase mock. Covers session checks,
 * draft privacy, moderation holds, owner preview, storage-path ownership and scrubbing of
 * private storage paths. Nothing touches a real database or bucket.
 * Run: node lib/mixtape-playback-route.test.mjs
 */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const libDir = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(libDir, "..");
const mockDir = mkdtempSync(join(tmpdir(), "mdb-mixtape-route-"));

const OWNER = "00000000-0000-4000-8000-0000000000a1";
const LISTENER = "00000000-0000-4000-8000-0000000000a2";
const ADMIN = "00000000-0000-4000-8000-0000000000a3";
const PUBLIC_TAPE = "00000000-0000-4000-8000-0000000000b1";
const DRAFT_TAPE = "00000000-0000-4000-8000-0000000000b2";
const HELD_TAPE = "00000000-0000-4000-8000-0000000000b3";
const PUBLIC_TRACK = "00000000-0000-4000-8000-0000000000c1";
const DRAFT_PARENT_TRACK = "00000000-0000-4000-8000-0000000000c2";
const HELD_TRACK = "00000000-0000-4000-8000-0000000000c3";
const DRAFT_TRACK = "00000000-0000-4000-8000-0000000000c4";
const BAD_PATH_TRACK = "00000000-0000-4000-8000-0000000000c5";
const NO_PATH_TRACK = "00000000-0000-4000-8000-0000000000c6";
const HELD_PARENT_TRACK = "00000000-0000-4000-8000-0000000000c7";
const SIGNED_BASE = "https://example.supabase.co/storage/v1/object/sign/mixtapes/";

writeFileSync(join(mockDir, "admin-auth.mjs"), `
export async function isAdminUserId(userId) { return globalThis.__mixtapeHarness.adminIds.has(userId); }
`);
writeFileSync(join(mockDir, "request-auth.mjs"), `
export function getSessionTokensFromRecord() { return {}; }
export async function requireMatchingUserId(_request, _route, userId) {
    const session = globalThis.__mixtapeHarness.sessionUserId;
    if (!session) return { ok: false, status: 401, error: "Session required." };
    if (session !== userId) return { ok: false, status: 403, error: "Session user mismatch." };
    return { ok: true, userId };
}
`);
writeFileSync(join(mockDir, "upload-lock-server.mjs"), `
export async function requireUploadAllowedForUserId(userId) { return { ok: true, userId }; }
`);
writeFileSync(join(mockDir, "server-supabase.mjs"), `
export function getErrorMessage(error) { return error instanceof Error ? error.message : String(error?.message || error); }
export function isUuid(value) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || "")); }
export function getSupabaseServerClient() { return globalThis.__mixtapeHarness.supabase; }
`);

const jiti = require("jiti")(import.meta.url, {
    alias: {
        "@/lib/admin-auth": join(mockDir, "admin-auth.mjs"),
        "@/lib/request-auth": join(mockDir, "request-auth.mjs"),
        "@/lib/upload-lock-server": join(mockDir, "upload-lock-server.mjs"),
        "@/lib/server-supabase": join(mockDir, "server-supabase.mjs"),
        "@": repoRoot,
    },
});

function createSupabaseMock(db) {
    const signedPaths = [];
    const writes = [];
    function from(table) {
        const filters = [];
        let inFilter = null;
        const rows = () => (db[table] || [])
            .filter((row) => filters.every(([column, value]) => row[column] === value))
            .filter((row) => !inFilter || inFilter[1].includes(row[inFilter[0]]));
        const fail = (op) => () => { writes.push(`${op}:${table}`); throw new Error(`write ${op} on ${table}`); };
        const builder = {
            select() { return builder; },
            eq(column, value) { filters.push([column, value]); return builder; },
            in(column, values) { inFilter = [column, values]; return builder; },
            order() { return builder; },
            limit() { return builder; },
            insert: fail("insert"),
            update: fail("update"),
            upsert: fail("upsert"),
            delete: fail("delete"),
            maybeSingle() { return Promise.resolve({ data: rows()[0] || null, error: null }); },
            then(onFulfilled, onRejected) { return Promise.resolve({ data: rows(), error: null }).then(onFulfilled, onRejected); },
        };
        return builder;
    }
    return {
        signedPaths,
        writes,
        from,
        rpc: async (name) => { writes.push(`rpc:${name}`); return { data: null, error: { message: "unexpected rpc" } }; },
        storage: {
            from(bucket) {
                return {
                    async createSignedUrl(path, ttl) {
                        signedPaths.push({ bucket, path, ttl });
                        if (globalThis.__mixtapeHarness.signFails) return { data: null, error: { message: "sign failed" } };
                        return { data: { signedUrl: `${SIGNED_BASE}${path}?token=test` }, error: null };
                    },
                };
            },
        },
    };
}

function tape(id, overrides = {}) {
    return {
        id, user_id: OWNER, title: `Tape ${id.slice(-2)}`, description: "", category_id: null, genre: "Hip-Hop",
        explicit_content: false, cover_image_url: "", cover_storage_path: `${OWNER}/${id}/cover.jpg`, status: "published",
        moderation_state: "clear", is_featured: false, release_date: null, published_at: "2026-12-01T00:00:00Z",
        play_count: 0, favorite_count: 0, created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z",
        ...overrides,
    };
}

function track(id, mixtapeId, position, overrides = {}) {
    return {
        id, mixtape_id: mixtapeId, user_id: OWNER, position, title: `Track ${id.slice(-2)}`, description: "",
        storage_path: `${OWNER}/${mixtapeId}/tracks/${id}.mp3`, media_url: "", file_name: "t.mp3", file_size: 100,
        mime_type: "audio/mpeg", duration_seconds: 180, status: "published", moderation_state: "clear", play_count: 0,
        published_at: "2026-12-01T00:00:00Z", created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z",
        ...overrides,
    };
}

function freshHarness({ sessionUserId = LISTENER, signFails = false } = {}) {
    const db = {
        mixtapes: [
            tape(PUBLIC_TAPE),
            // Mirrors Production today: a published track inside a draft mixtape.
            tape(DRAFT_TAPE, { status: "draft", published_at: null }),
            tape(HELD_TAPE, { moderation_state: "takedown_pending" }),
        ],
        mixtape_tracks: [
            track(PUBLIC_TRACK, PUBLIC_TAPE, 1),
            track(HELD_TRACK, PUBLIC_TAPE, 2, { moderation_state: "removed" }),
            track(DRAFT_TRACK, PUBLIC_TAPE, 3, { status: "draft" }),
            track(BAD_PATH_TRACK, PUBLIC_TAPE, 4, { storage_path: `${LISTENER}/${PUBLIC_TAPE}/tracks/x.mp3` }),
            track(NO_PATH_TRACK, PUBLIC_TAPE, 5, { storage_path: "" }),
            track(DRAFT_PARENT_TRACK, DRAFT_TAPE, 1),
            track(HELD_PARENT_TRACK, HELD_TAPE, 1),
        ],
        mixtape_categories: [],
        profiles: [{ id: OWNER, user_id: OWNER, display_name: "DJ Owner" }],
    };
    const supabase = createSupabaseMock(db);
    globalThis.__mixtapeHarness = { sessionUserId, adminIds: new Set([ADMIN]), supabase, signFails };
    return supabase;
}

const playbackRoute = await jiti.import(join(repoRoot, "app/api/mixtapes/playback/route.ts"));
const detailRoute = await jiti.import(join(repoRoot, "app/api/mixtapes/[id]/route.ts"));

async function play(body) {
    const response = await playbackRoute.POST(new Request("http://localhost/api/mixtapes/playback", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
    }));
    return { status: response.status, data: await response.json() };
}

async function detail(id, query = "") {
    const response = await detailRoute.GET(
        new Request(`http://localhost/api/mixtapes/${id}${query}`),
        { params: Promise.resolve({ id }) },
    );
    return { status: response.status, data: await response.json() };
}

try {
    // --- Route surface: listener read paths only, no write handlers ported ---
    assert.equal(typeof playbackRoute.POST, "function");
    assert.equal(typeof detailRoute.GET, "function");
    for (const verb of ["POST", "PATCH", "PUT", "DELETE"]) {
        assert.equal(detailRoute[verb], undefined, `detail route must not export ${verb}`);
    }

    // --- Playback: session required ---
    {
        const db = freshHarness({ sessionUserId: "" });
        const result = await play({ userId: LISTENER, trackId: PUBLIC_TRACK });
        assert.equal(result.status, 401);
        assert.equal(db.signedPaths.length, 0);
        freshHarness({ sessionUserId: LISTENER });
        assert.equal((await play({ trackId: PUBLIC_TRACK })).status, 401, "missing user id");
        assert.equal((await play({ userId: OWNER, trackId: PUBLIC_TRACK })).status, 403, "claimed user must match session");
    }

    // --- Playback: published + clear track for any signed-in listener ---
    {
        const db = freshHarness();
        const result = await play({ userId: LISTENER, trackId: PUBLIC_TRACK });
        assert.equal(result.status, 200);
        assert.equal(result.data.ok, true);
        assert.ok(result.data.signedUrl.startsWith(SIGNED_BASE));
        assert.equal(result.data.expiresIn, 3600);
        assert.equal(result.data.track.storagePath, "", "storage path is scrubbed from JSON");
        assert.equal(result.data.track.mediaUrl, "");
        assert.equal(result.data.bucket, undefined);
        assert.deepEqual(db.signedPaths, [{ bucket: "mixtapes", path: `${OWNER}/${PUBLIC_TAPE}/tracks/${PUBLIC_TRACK}.mp3`, ttl: 3600 }]);
        assert.deepEqual(db.writes, [], "playback never writes");
    }

    // --- Playback: drafts and moderation holds stay private to non-owners ---
    for (const trackId of [DRAFT_PARENT_TRACK, DRAFT_TRACK, HELD_TRACK, HELD_PARENT_TRACK]) {
        const db = freshHarness();
        const result = await play({ userId: LISTENER, trackId });
        assert.equal(result.status, 404, `listener cannot play ${trackId}`);
        assert.equal(result.data.signedUrl, undefined);
        assert.equal(db.signedPaths.length, 0, "no signed URL minted for private tracks");
    }

    // --- Playback: owner and admin may preview their private tracks ---
    for (const sessionUserId of [OWNER, ADMIN]) {
        const db = freshHarness({ sessionUserId });
        const result = await play({ userId: sessionUserId, trackId: DRAFT_PARENT_TRACK });
        assert.equal(result.status, 200, `${sessionUserId === OWNER ? "owner" : "admin"} preview`);
        assert.equal(db.signedPaths.length, 1);
    }

    // --- Playback: storage path must live under owner/mixtape/tracks ---
    {
        const db = freshHarness();
        const bad = await play({ userId: LISTENER, trackId: BAD_PATH_TRACK });
        assert.equal(bad.status, 409);
        assert.doesNotMatch(JSON.stringify(bad.data), /tracks\/x\.mp3/, "error does not echo the path");
        assert.equal((await play({ userId: LISTENER, trackId: NO_PATH_TRACK })).status, 409);
        assert.equal(db.signedPaths.length, 0);
    }

    // --- Playback: input validation, unsupported actions and signing failures ---
    {
        const db = freshHarness();
        assert.equal((await play({ userId: LISTENER, trackId: "not-a-uuid" })).status, 400);
        assert.equal((await play({ userId: LISTENER, trackId: "00000000-0000-4000-8000-0000000000ff" })).status, 404);
        for (const action of ["begin-session", "advance", "qualify"]) {
            assert.equal((await play({ userId: LISTENER, trackId: PUBLIC_TRACK, action })).status, 400, `${action} is not ported`);
        }
        assert.deepEqual(db.writes, [], "no RPCs or writes");
        freshHarness({ signFails: true });
        const failed = await play({ userId: LISTENER, trackId: PUBLIC_TRACK });
        assert.equal(failed.status, 500);
        assert.equal(failed.data.signedUrl, undefined);
    }

    // --- Detail: public mixtape shows only published + clear tracks, scrubbed ---
    {
        const db = freshHarness({ sessionUserId: "" });
        const result = await detail(PUBLIC_TAPE);
        assert.equal(result.status, 200);
        assert.equal(result.data.canManage, false);
        assert.equal(result.data.mixtape.coverStoragePath, "");
        assert.equal(result.data.mixtape.creatorName, "DJ Owner");
        assert.deepEqual(result.data.tracks.map((row) => row.id), [PUBLIC_TRACK, BAD_PATH_TRACK, NO_PATH_TRACK]);
        assert.ok(result.data.tracks.every((row) => row.storagePath === "" && row.mediaUrl === ""));
        assert.doesNotMatch(JSON.stringify(result.data), new RegExp(`${OWNER}/${PUBLIC_TAPE}`), "no storage paths in JSON");
        assert.deepEqual(db.writes, []);
    }

    // --- Detail: draft and held mixtapes are hidden from anonymous users and listeners ---
    {
        freshHarness({ sessionUserId: "" });
        assert.equal((await detail(DRAFT_TAPE, `?userId=${LISTENER}`)).status, 401);
        freshHarness({ sessionUserId: LISTENER });
        assert.equal((await detail(DRAFT_TAPE, `?userId=${LISTENER}`)).status, 404);
        assert.equal((await detail(HELD_TAPE, `?userId=${LISTENER}`)).status, 404);
        assert.equal((await detail("not-a-uuid")).status, 400);
    }

    // --- Detail: owner sees their own draft ---
    {
        freshHarness({ sessionUserId: OWNER });
        const result = await detail(DRAFT_TAPE, `?userId=${OWNER}`);
        assert.equal(result.status, 200);
        assert.equal(result.data.canManage, true);
    }

    // --- Client wiring keeps private media out of persistence ---
    {
        const page = readFileSync(join(repoRoot, "app/page.tsx"), "utf8");
        const savePlayStart = page.indexOf("function savePlay(song: Song) {");
        assert.ok(savePlayStart > 0);
        assert.match(
            page.slice(savePlayStart, savePlayStart + 300),
            /function savePlay\(song: Song\) \{\s*\/\/[^\n]*\n\s*if \(song\.mixtapeId\)\s*return;/,
            "every savePlay path (play and resume) skips Mixtape tracks",
        );
        assert.match(page, /\n    mixtapeId\?: string;\n\};\ntype SongTableRow/, "Song type carries mixtapeId");
        assert.doesNotMatch(page, /recordPlay/, "no per-call opt-out that resume could bypass");
        const client = readFileSync(join(repoRoot, "lib/home-mixtape-playback.ts"), "utf8");
        assert.doesNotMatch(client, /localStorage|sessionStorage/, "signed URLs are never stored");
        assert.doesNotMatch(client, /from\(["']mixtape_tracks["']\)/, "client never selects track storage paths directly");
    }

    console.log("mixtape-playback-route.test.mjs PASS");
}
finally {
    rmSync(mockDir, { recursive: true, force: true });
}
