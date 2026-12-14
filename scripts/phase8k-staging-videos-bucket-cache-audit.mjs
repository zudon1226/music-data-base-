/**
 * Phase 8K: inventory staging videos bucket, per-object purgeCache, anon verify.
 * Usage: node scripts/phase8k-staging-videos-bucket-cache-audit.mjs
 * Output: tmp/phase8k-videos-cache-audit/ (local only; may contain paths — do not commit)
 */
import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const STAGING_REF = "jzlegcbotqfzevtczwhx";
const PRODUCTION_REF = "aehuszoadgqtbkxsliyy";
const BUCKET = "videos";
const OUT_DIR = join(root, "tmp/phase8k-videos-cache-audit");
const VIDEO_BYTE_FLOOR = 100_000;
const PURGE_API = "@supabase/storage-js purgeCache → DELETE /cdn/{bucket}/{path} (service_role)";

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

function pathHash(path) {
    return createHash("sha256").update(path).digest("hex").slice(0, 16);
}

function isAnonymousVideoLeak(probe) {
    const ct = (probe.contentType || "").toLowerCase();
    if (probe.status === 200 && probe.bodyBytes >= VIDEO_BYTE_FLOOR && ct.startsWith("video/")) {
        return true;
    }
    if (probe.status === 200 && probe.bodyBytes >= VIDEO_BYTE_FLOOR && probe.cf === "HIT") {
        return true;
    }
    return false;
}

async function listAllObjectPaths(client, prefix = "") {
    const files = [];
    let offset = 0;
    const limit = 100;
    for (;;) {
        const { data, error } = await client.storage.from(BUCKET).list(prefix, {
            limit,
            offset,
            sortBy: { column: "name", order: "asc" },
        });
        if (error) {
            throw new Error(`list failed at prefix "${prefix}": ${error.message}`);
        }
        if (!data?.length) break;
        for (const item of data) {
            const rel = prefix ? `${prefix}/${item.name}` : item.name;
            if (item.id == null) {
                files.push(...await listAllObjectPaths(client, rel));
            }
            else {
                files.push(rel);
            }
        }
        if (data.length < limit) break;
        offset += limit;
    }
    return files;
}

async function anonProbe(baseUrl, anonKey, objectPath) {
    const enc = objectPath.split("/").map(encodeURIComponent).join("/");
    const objectUrl = `${baseUrl}/storage/v1/object/${BUCKET}/${enc}`;
    const headers = { apikey: anonKey, Authorization: `Bearer ${anonKey}` };
    const bareRes = await fetch(objectUrl, { headers, cache: "no-store" });
    const bareBuf = await bareRes.arrayBuffer();
    const bustRes = await fetch(`${objectUrl}?mdb8k=${Date.now()}-${pathHash(objectPath)}`, {
        headers,
        cache: "no-store",
    });
    const bustBuf = await bustRes.arrayBuffer();
    return {
        bare: {
            status: bareRes.status,
            bodyBytes: bareBuf.byteLength,
            cf: bareRes.headers.get("cf-cache-status"),
            contentType: bareRes.headers.get("content-type") || "",
        },
        bust: {
            status: bustRes.status,
            bodyBytes: bustBuf.byteLength,
            cf: bustRes.headers.get("cf-cache-status"),
            contentType: bustRes.headers.get("content-type") || "",
        },
    };
}

function summarizeConsole(results) {
    const purgedOk = results.filter((r) => r.purge.ok).length;
    const verifiedOk = results.filter((r) => r.verify.ok).length;
    const purgeFail = results.filter((r) => !r.purge.ok).length;
    const verifyFail = results.filter((r) => r.purge.ok && !r.verify.ok).length;
    const staleHits = results.filter((r) => r.verify.staleCdnHit).length;
    console.log(
        JSON.stringify({
            phase: "8K",
            projectRef: STAGING_REF,
            bucket: BUCKET,
            objectCount: results.length,
            purgeSuccess: purgedOk,
            purgeFailed: purgeFail,
            anonVerifyPass: verifiedOk,
            anonVerifyFail: verifyFail,
            staleCdnHitsRemaining: staleHits,
            evidenceDir: "tmp/phase8k-videos-cache-audit/",
            purgeApi: PURGE_API,
        }),
    );
}

const env = parseEnv(join(root, ".env.staging.local"));
const baseUrl = String(env.NEXT_PUBLIC_SUPABASE_URL || "")
    .replace(/\/rest\/v1\/?$/i, "")
    .replace(/\/$/, "");
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_KEY || "";

if (!baseUrl.includes(STAGING_REF) || baseUrl.includes(PRODUCTION_REF)) {
    console.error(JSON.stringify({ error: "staging_ref_guard_failed" }));
    process.exit(1);
}
if (!serviceKey || !anonKey) {
    console.error(JSON.stringify({ error: "missing_staging_keys" }));
    process.exit(1);
}

mkdirSync(OUT_DIR, { recursive: true });
const stamp = new Date().toISOString();
const admin = createClient(baseUrl, serviceKey, { auth: { persistSession: false } });

let inventory = [];
try {
    inventory = await listAllObjectPaths(admin, "");
    inventory.sort();
}
catch (error) {
    const fatal = { stamp, error: String(error.message || error) };
    writeFileSync(join(OUT_DIR, "inventory-error.json"), JSON.stringify(fatal, null, 2));
    console.error(JSON.stringify(fatal));
    process.exit(1);
}

writeFileSync(
    join(OUT_DIR, "inventory-paths.json"),
    JSON.stringify({ stamp, projectRef: STAGING_REF, bucket: BUCKET, count: inventory.length, paths: inventory }, null, 2),
);

const results = [];
for (const objectPath of inventory) {
    const hash = pathHash(objectPath);
    const purge = await admin.storage.from(BUCKET).purgeCache(objectPath);
    const purgeOk = !purge.error && purge.data?.message === "success";
    const entry = {
        pathHash: hash,
        purge: {
            ok: purgeOk,
            message: purge.error ? String(purge.error.message || purge.error).slice(0, 200) : purge.data?.message || "",
        },
        verify: { ok: false, staleCdnHit: false, bare: null, bust: null },
    };
    if (purgeOk) {
        await new Promise((r) => setTimeout(r, 1500));
        let probes = await anonProbe(baseUrl, anonKey, objectPath);
        if (isAnonymousVideoLeak(probes.bare)) {
            await admin.storage.from(BUCKET).purgeCache(objectPath);
            await new Promise((r) => setTimeout(r, 2500));
            probes = await anonProbe(baseUrl, anonKey, objectPath);
        }
        entry.verify.bare = probes.bare;
        entry.verify.bust = probes.bust;
        const leakBare = isAnonymousVideoLeak(probes.bare);
        const leakBust = isAnonymousVideoLeak(probes.bust);
        entry.verify.staleCdnHit = leakBare && probes.bare.cf === "HIT";
        entry.verify.ok = !leakBare && !leakBust;
    }
    results.push(entry);
    writeFileSync(
        join(OUT_DIR, "per-object-results.json"),
        JSON.stringify({ stamp, results }, null, 2),
    );
}

const summary = {
    stamp,
    projectRef: STAGING_REF,
    bucket: BUCKET,
    purgeApi: PURGE_API,
    inventoryCount: inventory.length,
    purgeSuccess: results.filter((r) => r.purge.ok).length,
    purgeFailed: results.filter((r) => !r.purge.ok).length,
    anonVerifiedDenied: results.filter((r) => r.purge.ok && r.verify.ok).length,
    anonVerifyFailed: results.filter((r) => r.purge.ok && !r.verify.ok).length,
    unresolvedPurge: results.filter((r) => !r.purge.ok).map((r) => r.pathHash),
    staleCdnHits: results.filter((r) => r.verify.staleCdnHit).map((r) => r.pathHash),
    failedVerify: results.filter((r) => r.purge.ok && !r.verify.ok).map((r) => ({
        pathHash: r.pathHash,
        bare: r.verify.bare,
        bust: r.verify.bust,
    })),
};

writeFileSync(join(OUT_DIR, "summary.json"), JSON.stringify(summary, null, 2));
summarizeConsole(results);

const exitFail = summary.anonVerifyFailed > 0 || summary.purgeFailed > 0 || summary.staleCdnHits.length > 0;
process.exit(exitFail ? 1 : 0);