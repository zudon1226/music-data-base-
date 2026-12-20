/**
 * Staging songs Storage HTTP probes (anon deny after 202612171030; service-role infra).
 * Uses fetch only (Node 20 friendly). No credentials logged.
 *
 * Usage: node scripts/verify-staging-songs-rls-storage.mjs
 * Env: .env.staging.local (staging ref jzlegcbotqfzevtczwhx only)
 */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const STAGING_REF = "jzlegcbotqfzevtczwhx";
const PRODUCTION_REF = "aehuszoadgqtbkxsliyy";

const results = [];
let fails = 0;

function record(id, status, detail = {}) {
    results.push({ id, status, detail });
    if (status === "FAIL") fails += 1;
    console.log(JSON.stringify({ id, status, detail }));
}

function parseEnv(path) {
    const env = {};
    if (!existsSync(path)) return env;
    for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        const i = t.indexOf("=");
        if (i < 1) continue;
        env[t.slice(0, i).trim()] = t.slice(i + 1).trim();
    }
    return env;
}

function normalizeUrl(raw) {
    return String(raw || "").replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
}

function encodePath(path) {
    return String(path || "").replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/");
}

const env = parseEnv(join(root, ".env.staging.local"));
const url = normalizeUrl(env.NEXT_PUBLIC_SUPABASE_URL || "");
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || "";

if (!url.includes(STAGING_REF) || url.includes(PRODUCTION_REF)) {
    record("staging-ref-guard", "FAIL", { reason: "must target staging only" });
    process.exit(1);
}

async function storageGet(bucket, path, key) {
    const cacheBust = `mdb10s6=${Date.now()}`;
    const target = `${url}/storage/v1/object/${bucket}/${encodePath(path)}?${cacheBust}`;
    const res = await fetch(target, {
        headers: { apikey: key, Authorization: `Bearer ${key}` },
        cache: "no-store",
    });
    const ct = res.headers.get("content-type") || "";
    let hint = "";
    if (ct.includes("json")) {
        const j = await res.json().catch(() => ({}));
        hint = String(j.message || j.error || "").slice(0, 80);
    } else if (res.ok) {
        hint = "binary";
    }
    return { status: res.status, contentType: ct.slice(0, 32), hint };
}

const songRes = await fetch(
    `${url}/rest/v1/songs?select=storage_path&storage_path=not.is.null&limit=1`,
    { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } },
);
const songs = await songRes.json().catch(() => []);
const storagePath = songs[0]?.storage_path;

if (!storagePath) {
    record("catalog-song-path", "BLOCKED", { reason: "no_song_storage_path" });
} else {
    const publicHead = await fetch(
        `${url}/storage/v1/object/public/songs/${encodePath(storagePath)}`,
        { method: "HEAD", headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` } },
    );
    record("anon-public-songs-url-denied", publicHead.status >= 400 ? "PASS" : "FAIL", {
        status: publicHead.status,
        expect: "400+ when bucket private",
    });

    const anonObj = await storageGet("songs", storagePath, anonKey);
    const denyAnon = anonObj.status >= 400 || !anonObj.contentType.includes("audio");
    record("anon-object-songs-denied", denyAnon ? "PASS" : "FAIL", {
        status: anonObj.status,
        contentType: anonObj.contentType,
        hint: anonObj.hint,
        expect: "deny after songs_bucket_select_guard migration",
    });

    const svcObj = await storageGet("songs", storagePath, serviceKey);
    record("service-role-songs-download", svcObj.status === 200 && svcObj.hint === "binary" ? "PASS" : "FAIL", {
        status: svcObj.status,
        contentType: svcObj.contentType,
        expect: "200 for /api/audio infra",
    });
}

// Video regression: anon object still denied (unchanged policies).
const videoRes = await fetch(
    `${url}/rest/v1/videos?select=storage_path&moderation_state=eq.clear&storage_path=not.is.null&limit=1`,
    { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } },
);
const videos = await videoRes.json().catch(() => []);
const videoPath = videos[0]?.storage_path;
if (videoPath) {
    const anonVideo = await storageGet("videos", videoPath, anonKey);
    const videoDenied = anonVideo.status >= 400;
    record("anon-object-videos-still-denied", videoDenied ? "PASS" : "FAIL", {
        status: anonVideo.status,
        hint: anonVideo.hint,
    });
}

console.error(`VERIFY_STAGING_SONGS_RLS_STORAGE_FAILS=${fails}`);
process.exit(fails === 0 ? 0 : 1);