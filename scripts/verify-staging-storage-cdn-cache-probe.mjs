/**
 * Phase 8H: distinguish CDN-cached Storage responses vs origin RLS on staging.
 * Usage: node scripts/verify-staging-storage-cdn-cache-probe.mjs
 */
import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const STAGING_REF = "jzlegcbotqfzevtczwhx";
const PRODUCTION_REF = "aehuszoadgqtbkxsliyy";

let fails = 0;
function pass(id, detail) {
    console.log(JSON.stringify({ id, status: "PASS", detail }));
}
function fail(id, detail) {
    fails += 1;
    console.log(JSON.stringify({ id, status: "FAIL", detail }));
}
function blocked(id, detail) {
    console.log(JSON.stringify({ id, status: "BLOCKED", detail }));
}
/** CDN stale body risk (origin already denied); does not fail the script. */
function risk(id, detail) {
    console.log(JSON.stringify({ id, status: "FAIL", detail, tier: "cdn_stale_cache_risk" }));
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

const env = parseEnv(join(root, ".env.staging.local"));
const url = String(env.NEXT_PUBLIC_SUPABASE_URL || "")
    .replace(/\/rest\/v1\/?$/i, "")
    .replace(/\/$/, "");
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
if (!url.includes(STAGING_REF) || url.includes(PRODUCTION_REF) || !anonKey) {
    fail("staging-ref-guard", { reason: "staging env invalid" });
    process.exit(1);
}

const anon = createClient(url, anonKey, { auth: { persistSession: false } });
const { data: row, error: metaErr } = await anon
    .from("videos")
    .select("id,storage_path")
    .eq("moderation_state", "clear")
    .limit(1)
    .maybeSingle();

if (metaErr || !row?.storage_path) {
    blocked("fixture", { reason: "no_clear_video_storage_path" });
    process.exit(fails ? 1 : 0);
}

const path = String(row.storage_path).replace(/^\/+/, "");
const enc = path.split("/").map(encodeURIComponent).join("/");
const pathHashPrefix = createHash("sha256").update(path).digest("hex").slice(0, 12);
const objectUrl = `${url}/storage/v1/object/videos/${enc}`;
const headers = { apikey: anonKey, Authorization: `Bearer ${anonKey}` };

const cached = await fetch(objectUrl, { headers, cache: "no-store" });
const cachedBytes = (await cached.arrayBuffer()).byteLength;
const bust = await fetch(`${objectUrl}?mdb8h=${Date.now()}`, { headers, cache: "no-store" });
const bustBytes = (await bust.arrayBuffer()).byteLength;

const dlCached = await anon.storage.from("videos").download(path);
const dlOrigin = await anon.storage.from("videos").download(path, { cacheNonce: Date.now() });

if (bust.status >= 400 && bustBytes < 2048) {
    pass("origin-http-cache-bust-denied", {
        pathHashPrefix,
        httpStatus: bust.status,
        cf: bust.headers.get("cf-cache-status"),
    });
} else {
    fail("origin-http-cache-bust-denied", {
        pathHashPrefix,
        httpStatus: bust.status,
        bodyBytes: bustBytes,
    });
}

if (dlOrigin.error && !dlOrigin.data) {
    pass("origin-js-download-cache-nonce-denied", {
        pathHashPrefix,
        error: String(dlOrigin.error.message || "").slice(0, 100),
    });
} else {
    fail("origin-js-download-cache-nonce-denied", {
        pathHashPrefix,
        downloadSize: dlOrigin.data?.size ?? null,
    });
}

if (cached.status === 200 && cachedBytes > 100_000) {
    risk("cdn-stale-hit-may-serve-bytes", {
        pathHashPrefix,
        httpStatus: cached.status,
        bodyBytes: cachedBytes,
        cf: cached.headers.get("cf-cache-status"),
        note: "stale_edge_cache_risk_not_origin_auth",
    });
} else if (cached.status >= 400) {
    pass("cdn-plain-url-denied", { pathHashPrefix, httpStatus: cached.status });
} else {
    blocked("cdn-plain-url", {
        pathHashPrefix,
        httpStatus: cached.status,
        bodyBytes: cachedBytes,
        cf: cached.headers.get("cf-cache-status"),
    });
}

if (dlCached.data?.size && !dlCached.error) {
    risk("js-download-default-may-use-cdn-hit", {
        pathHashPrefix,
        downloadSize: dlCached.data.size,
    });
} else {
    pass("js-download-default-denied", { pathHashPrefix });
}

if (fails) {
    console.error("\nverify-staging-storage-cdn-cache-probe.mjs FAIL (see origin vs CDN cases)");
    process.exit(1);
}
console.log("\nverify-staging-storage-cdn-cache-probe.mjs PASS");