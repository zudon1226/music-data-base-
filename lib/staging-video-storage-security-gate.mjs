/**
 * Staging-only video bucket CDN purge + anonymous denial gate (Phase 8L/8K).
 * Importable for scripts and unit tests.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export const STAGING_PROJECT_REF = "jzlegcbotqfzevtczwhx";
export const PRODUCTION_PROJECT_REF = "aehuszoadgqtbkxsliyy";
export const VIDEOS_BUCKET = "videos";
export const VIDEO_BYTE_LEAK_FLOOR = 100_000;
export const PURGE_API_DOC =
    "@supabase/storage-js purgeCache → DELETE /cdn/{bucket}/{path} (service_role JWT)";

export function pathHash16(objectPath) {
    return createHash("sha256").update(String(objectPath || "")).digest("hex").slice(0, 16);
}

export function parseEnvFile(path) {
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

export function normalizeSupabaseBaseUrl(url) {
    return String(url || "")
        .replace(/\/rest\/v1\/?$/i, "")
        .replace(/\/$/, "");
}

export function assertStagingGateTarget({ baseUrl, anonKey, serviceKey }) {
    if (!baseUrl.includes(STAGING_PROJECT_REF) || baseUrl.includes(PRODUCTION_PROJECT_REF)) {
        return { ok: false, code: "wrong_project_ref", message: "staging project ref guard failed" };
    }
    if (!anonKey || !serviceKey) {
        return { ok: false, code: "missing_credentials", message: "staging anon or service role key missing" };
    }
    return { ok: true };
}

export function isAnonymousVideoByteLeak(probe) {
    if (!probe) return false;
    const ct = String(probe.contentType || "").toLowerCase();
    const status = Number(probe.status);
    const bodyBytes = Number(probe.bodyBytes) || 0;
  const cf = probe.cf;
    if (status === 200 && bodyBytes >= VIDEO_BYTE_LEAK_FLOOR && ct.startsWith("video/")) {
        return true;
    }
    if (status === 200 && bodyBytes >= VIDEO_BYTE_LEAK_FLOOR && cf === "HIT") {
        return true;
    }
    return false;
}

export function evaluateObjectGateResult(entry) {
    if (!entry.purge?.ok) {
        return { ok: false, reason: "purge_failed", entry };
    }
    const bareLeak = isAnonymousVideoByteLeak(entry.verify?.bare);
    const bustLeak = isAnonymousVideoByteLeak(entry.verify?.bust);
    if (bareLeak || bustLeak) {
        return { ok: false, reason: bareLeak ? "bare_url_video_leak" : "cache_bust_video_leak", entry };
    }
    return { ok: true, entry };
}

export function evaluateBucketGateSummary(summary) {
    const failures = [];
    if ((summary.purgeFailed ?? 0) > 0) failures.push("purge_failures");
    if ((summary.anonVerifyFailed ?? 0) > 0) failures.push("anon_verify_failures");
    if ((summary.staleCdnHits?.length ?? 0) > 0) failures.push("stale_cdn_hits");
    return { ok: failures.length === 0, failures, summary };
}

export function diffInventoryPaths(previousPaths, currentPaths) {
    const prev = new Set(previousPaths || []);
    const cur = new Set(currentPaths || []);
    const added = [...cur].filter((p) => !prev.has(p)).sort();
    const removed = [...prev].filter((p) => !cur.has(p)).sort();
    return {
        added,
        removed,
        addedHashes: added.map(pathHash16),
        removedHashes: removed.map(pathHash16),
    };
}

export function loadPreviousInventoryPaths(inventoryFilePath) {
    if (!existsSync(inventoryFilePath)) return [];
    try {
        const parsed = JSON.parse(readFileSync(inventoryFilePath, "utf8"));
        return Array.isArray(parsed.paths) ? parsed.paths : [];
    }
    catch {
        return [];
    }
}

export async function listAllVideosObjectPaths(storageClient, bucket = VIDEOS_BUCKET, prefix = "") {
    const files = [];
    let offset = 0;
    const limit = 100;
    for (;;) {
        const { data, error } = await storageClient.storage.from(bucket).list(prefix, {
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
                files.push(...await listAllVideosObjectPaths(storageClient, bucket, rel));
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

export async function probeAnonymousObjectUrls({
    baseUrl,
    anonKey,
    objectPath,
    bucket = VIDEOS_BUCKET,
    fetchImpl = fetch,
    cacheBustToken,
}) {
    const enc = objectPath.split("/").map(encodeURIComponent).join("/");
    const objectUrl = `${baseUrl}/storage/v1/object/${bucket}/${enc}`;
    const headers = { apikey: anonKey, Authorization: `Bearer ${anonKey}` };
    const token = cacheBustToken || `mdb8l-${Date.now()}-${pathHash16(objectPath)}`;
    const bareRes = await fetchImpl(objectUrl, { headers, cache: "no-store" });
    const bareBuf = await bareRes.arrayBuffer();
    const bustRes = await fetchImpl(`${objectUrl}?${token}`, { headers, cache: "no-store" });
    const bustBuf = await bustRes.arrayBuffer();
    const shape = (res, buf) => ({
        status: res.status,
        bodyBytes: buf.byteLength,
        cf: res.headers.get("cf-cache-status"),
        contentType: res.headers.get("content-type") || "",
    });
    return { bare: shape(bareRes, bareBuf), bust: shape(bustRes, bustBuf) };
}

export async function purgeAndVerifyVideosObject({
    adminClient,
    baseUrl,
    anonKey,
    objectPath,
    bucket = VIDEOS_BUCKET,
    fetchImpl = fetch,
    postPurgeDelayMs = 1500,
    retryPurgeDelayMs = 2500,
}) {
    const hash = pathHash16(objectPath);
    const purge = await adminClient.storage.from(bucket).purgeCache(objectPath);
    const purgeOk = !purge.error && purge.data?.message === "success";
    const entry = {
        pathHash: hash,
        purge: {
            ok: purgeOk,
            message: purge.error
                ? String(purge.error.message || purge.error).slice(0, 200)
                : purge.data?.message || "",
        },
        verify: { ok: false, staleCdnHit: false, bare: null, bust: null },
    };
    if (!purgeOk) {
        return entry;
    }
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    await sleep(postPurgeDelayMs);
    let probes = await probeAnonymousObjectUrls({ baseUrl, anonKey, objectPath, bucket, fetchImpl });
    if (isAnonymousVideoByteLeak(probes.bare)) {
        await adminClient.storage.from(bucket).purgeCache(objectPath);
        await sleep(retryPurgeDelayMs);
        probes = await probeAnonymousObjectUrls({ baseUrl, anonKey, objectPath, bucket, fetchImpl });
    }
    entry.verify.bare = probes.bare;
    entry.verify.bust = probes.bust;
    const bareLeak = isAnonymousVideoByteLeak(probes.bare);
    const bustLeak = isAnonymousVideoByteLeak(probes.bust);
    entry.verify.staleCdnHit = bareLeak && probes.bare.cf === "HIT";
    entry.verify.ok = !bareLeak && !bustLeak;
    return entry;
}

export async function runVideosBucketSecurityAudit({
    adminClient,
    baseUrl,
    anonKey,
    outDir,
    previousInventoryPath,
    bucket = VIDEOS_BUCKET,
    fetchImpl = fetch,
}) {
    mkdirSync(outDir, { recursive: true });
    const stamp = new Date().toISOString();
    const previousPaths = loadPreviousInventoryPaths(previousInventoryPath);
    const inventory = (await listAllVideosObjectPaths(adminClient, bucket, "")).sort();
    const inventoryDelta = diffInventoryPaths(previousPaths, inventory);

    writeFileSync(
        join(outDir, "inventory-paths.json"),
        JSON.stringify(
            { stamp, projectRef: STAGING_PROJECT_REF, bucket, count: inventory.length, paths: inventory },
            null,
            2,
        ),
    );

    const results = [];
    for (const objectPath of inventory) {
        const entry = await purgeAndVerifyVideosObject({
            adminClient,
            baseUrl,
            anonKey,
            objectPath,
            bucket,
            fetchImpl,
        });
        results.push(entry);
    }

    const summary = {
        stamp,
        phase: "8L",
        projectRef: STAGING_PROJECT_REF,
        bucket,
        purgeApi: PURGE_API_DOC,
        inventoryCount: inventory.length,
        inventoryDelta: {
            previousCount: previousPaths.length,
            addedCount: inventoryDelta.added.length,
            removedCount: inventoryDelta.removed.length,
            addedHashes: inventoryDelta.addedHashes,
            removedHashes: inventoryDelta.removedHashes,
        },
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

    writeFileSync(join(outDir, "per-object-results.json"), JSON.stringify({ stamp, results }, null, 2));
    writeFileSync(join(outDir, "summary.json"), JSON.stringify(summary, null, 2));

    const gate = evaluateBucketGateSummary(summary);
    return { summary, results, gate, inventoryDelta };
}

export function writeGateManifest(outDir, manifest) {
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, "gate-run.json"), JSON.stringify(manifest, null, 2));
}