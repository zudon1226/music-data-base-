import assert from "node:assert/strict";
import {
    assertStagingGateTarget,
    diffInventoryPaths,
    evaluateBucketGateSummary,
    evaluateObjectGateResult,
    isAnonymousVideoByteLeak,
    listAllVideosObjectPaths,
    pathHash16,
    PRODUCTION_PROJECT_REF,
    runVideosBucketSecurityAudit,
    STAGING_PROJECT_REF,
    VIDEO_BYTE_LEAK_FLOOR,
} from "./staging-video-storage-security-gate.mjs";

assert.equal(
    isAnonymousVideoByteLeak({
        status: 200,
        bodyBytes: VIDEO_BYTE_LEAK_FLOOR + 1,
        contentType: "video/mp4",
        cf: "HIT",
    }),
    true,
);
assert.equal(
    isAnonymousVideoByteLeak({ status: 400, bodyBytes: 88, contentType: "application/json", cf: "BYPASS" }),
    false,
);
assert.equal(
    isAnonymousVideoByteLeak({ status: 200, bodyBytes: 50, contentType: "application/json", cf: "HIT" }),
    false,
);

const okEntry = evaluateObjectGateResult({
    purge: { ok: true },
    verify: {
        ok: true,
        bare: { status: 400, bodyBytes: 88, contentType: "application/json", cf: "BYPASS" },
        bust: { status: 400, bodyBytes: 88, contentType: "application/json", cf: "BYPASS" },
    },
});
assert.equal(okEntry.ok, true);

const bareLeak = evaluateObjectGateResult({
    purge: { ok: true },
    verify: {
        bare: { status: 200, bodyBytes: 1_200_000, contentType: "video/mp4", cf: "HIT" },
        bust: { status: 400, bodyBytes: 88, contentType: "application/json", cf: "BYPASS" },
    },
});
assert.equal(bareLeak.ok, false);
assert.equal(bareLeak.reason, "bare_url_video_leak");

const bustLeak = evaluateObjectGateResult({
    purge: { ok: true },
    verify: {
        bare: { status: 400, bodyBytes: 88, contentType: "application/json", cf: "BYPASS" },
        bust: { status: 200, bodyBytes: 1_200_000, contentType: "video/mp4", cf: "BYPASS" },
    },
});
assert.equal(bustLeak.ok, false);
assert.equal(bustLeak.reason, "cache_bust_video_leak");

const purgeFail = evaluateObjectGateResult({ purge: { ok: false, message: "denied" }, verify: {} });
assert.equal(purgeFail.ok, false);
assert.equal(purgeFail.reason, "purge_failed");

assert.deepEqual(diffInventoryPaths(["a/x.mp4"], ["a/x.mp4", "b/y.mp4"]).addedHashes, [pathHash16("b/y.mp4")]);
assert.deepEqual(diffInventoryPaths(["old.mp4"], []).removedHashes, [pathHash16("old.mp4")]);

const passSummary = evaluateBucketGateSummary({
    purgeFailed: 0,
    anonVerifyFailed: 0,
    staleCdnHits: [],
});
assert.equal(passSummary.ok, true);

const failSummary = evaluateBucketGateSummary({
    purgeFailed: 1,
    anonVerifyFailed: 0,
    staleCdnHits: [],
});
assert.equal(failSummary.ok, false);

assert.equal(
    assertStagingGateTarget({
        baseUrl: `https://${PRODUCTION_PROJECT_REF}.supabase.co`,
        anonKey: "x",
        serviceKey: "y",
    }).ok,
    false,
);
assert.equal(
    assertStagingGateTarget({
        baseUrl: `https://${STAGING_PROJECT_REF}.supabase.co`,
        anonKey: "",
        serviceKey: "y",
    }).code,
    "missing_credentials",
);
assert.equal(
    assertStagingGateTarget({
        baseUrl: `https://${STAGING_PROJECT_REF}.supabase.co`,
        anonKey: "anon",
        serviceKey: "svc",
    }).ok,
    true,
);

const nestedListed = await listAllVideosObjectPaths({
    storage: {
        from: () => ({
            list: async (prefix) => {
                if (prefix === "") {
                    return { data: [{ name: "user-a", id: null }], error: null };
                }
                if (prefix === "user-a") {
                    return {
                        data: [
                            { name: "nested", id: null },
                            { name: "clip.mp4", id: "file-1" },
                        ],
                        error: null,
                    };
                }
                if (prefix === "user-a/nested") {
                    return { data: [{ name: "deep.mp4", id: "file-2" }], error: null };
                }
                return { data: [], error: null };
            },
        }),
    },
});
assert.deepEqual(nestedListed.sort(), ["user-a/clip.mp4", "user-a/nested/deep.mp4"].sort());

const mockFetch = async (url) => {
    const isBust = url.includes("?");
    return {
        status: isBust ? 400 : 200,
        headers: { get: (k) => (k === "cf-cache-status" ? (isBust ? "BYPASS" : "HIT") : isBust ? "application/json" : "video/mp4") },
        arrayBuffer: async () => new Uint8Array(isBust ? 88 : VIDEO_BYTE_LEAK_FLOOR + 1000).buffer,
    };
};

const mockAdminEmpty = {
    storage: {
        from: () => ({
            list: async () => ({ data: [], error: null }),
            purgeCache: async () => ({ data: { message: "success" }, error: null }),
        }),
    },
};

const emptyAudit = await runVideosBucketSecurityAudit({
    adminClient: mockAdminEmpty,
    baseUrl: `https://${STAGING_PROJECT_REF}.supabase.co`,
    anonKey: "test-anon",
    outDir: "tmp/staging-video-security-gate-test-empty",
    previousInventoryPath: "tmp/nonexistent-inventory.json",
    fetchImpl: mockFetch,
});
assert.equal(emptyAudit.summary.inventoryCount, 0);
assert.equal(emptyAudit.gate.ok, true);

// Mock list with one object — bare leak should fail gate
const mockAdminList = {
    storage: {
        from: () => ({
            list: async () => ({ data: [{ name: "u/v.mp4", id: "1" }], error: null }),
            purgeCache: async () => ({ data: { message: "success" }, error: null }),
        }),
    },
};
const leakAudit = await runVideosBucketSecurityAudit({
    adminClient: mockAdminList,
    baseUrl: `https://${STAGING_PROJECT_REF}.supabase.co`,
    anonKey: "test-anon",
    outDir: "tmp/staging-video-security-gate-test-leak",
    previousInventoryPath: "tmp/nonexistent-inventory.json",
    fetchImpl: mockFetch,
});
assert.equal(leakAudit.summary.inventoryCount, 1);
assert.equal(leakAudit.gate.ok, false);
assert.equal(leakAudit.summary.anonVerifyFailed, 1);

// Purge API failure
const mockPurgeFail = {
    storage: {
        from: () => ({
            list: async () => ({ data: [{ name: "only.mp4", id: "1" }], error: null }),
            purgeCache: async () => ({ data: null, error: { message: "CDN purge disabled" } }),
        }),
    },
};
const purgeFailAudit = await runVideosBucketSecurityAudit({
    adminClient: mockPurgeFail,
    baseUrl: `https://${STAGING_PROJECT_REF}.supabase.co`,
    anonKey: "test-anon",
    outDir: "tmp/staging-video-security-gate-test-purge-fail",
    previousInventoryPath: "tmp/nonexistent-inventory.json",
    fetchImpl: mockFetch,
});
assert.equal(purgeFailAudit.summary.purgeFailed, 1);
assert.equal(purgeFailAudit.gate.ok, false);

console.log("staging-video-storage-security-gate.test.mjs PASS");