/**
 * Phase 10R.4 — purchase-bound sales download entitlement.
 * Run: node lib/sales-download-entitlement.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const jiti = require("jiti")(import.meta.url, { alias: { "@": repoRoot } });

const entitlement = jiti("./sales-download-entitlement.ts");
const salesUrl = jiti("./sales-download-url.ts");
const songPolicy = jiti("./song-private-bucket-policy.ts");
const catalog = jiti("./catalog-audio-delivery-url.ts");

const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ITEM_SONG = "11111111-1111-4111-8111-111111111111";
const ITEM_BEAT = "22222222-2222-4222-8222-222222222222";

function read(rel) {
    return readFileSync(join(repoRoot, rel), "utf8");
}

function evaluate(rows, userId, itemType, itemId, licenseType = "") {
    return entitlement.evaluatePurchaseRowsForSalesDownload({
        rows,
        authenticatedUserId: userId,
        itemId,
        itemType,
        licenseType,
    });
}

// Valid completed purchase
const paid = evaluate(
    [{ user_id: USER_A, item_id: ITEM_SONG, item_type: "song", status: "completed", id: "p1" }],
    USER_A,
    "song",
    ITEM_SONG,
);
assert.equal(paid.ok, true);

// Unauthenticated (empty user) — no matching rows
const noUser = evaluate(
    [{ user_id: USER_A, item_id: ITEM_SONG, item_type: "song", status: "completed" }],
    "",
    "song",
    ITEM_SONG,
);
assert.equal(noUser.ok, false);
assert.equal(noUser.code, "PURCHASE_REQUIRED");

// Authenticated without purchase
const noPurchase = evaluate([], USER_A, "song", ITEM_SONG);
assert.equal(noPurchase.ok, false);
assert.equal(noPurchase.code, "PURCHASE_REQUIRED");

// Cross-user
const cross = evaluate(
    [{ user_id: USER_B, item_id: ITEM_SONG, item_type: "song", status: "completed" }],
    USER_A,
    "song",
    ITEM_SONG,
);
assert.equal(cross.ok, false);

// Refunded
const refunded = evaluate(
    [{ user_id: USER_A, item_id: ITEM_SONG, item_type: "song", status: "refunded" }],
    USER_A,
    "song",
    ITEM_SONG,
);
assert.equal(refunded.ok, false);
assert.equal(refunded.code, "ENTITLEMENT_REVOKED");

// Cancelled / failed
const cancelled = evaluate(
    [{ user_id: USER_A, item_id: ITEM_SONG, item_type: "song", status: "cancelled" }],
    USER_A,
    "song",
    ITEM_SONG,
);
assert.equal(cancelled.ok, false);

const failed = evaluate(
    [{ user_id: USER_A, item_id: ITEM_SONG, item_type: "song", status: "failed" }],
    USER_A,
    "song",
    ITEM_SONG,
);
assert.equal(failed.ok, false);
assert.equal(failed.code, "ENTITLEMENT_REVOKED");

// Pending paid
const pending = evaluate(
    [{ user_id: USER_A, item_id: ITEM_SONG, item_type: "song", status: "pending" }],
    USER_A,
    "song",
    ITEM_SONG,
);
assert.equal(pending.ok, false);
assert.equal(pending.code, "PAYMENT_CONFIRMATION_REQUIRED");

// Beat with license
const beatOk = evaluate(
    [{
        user_id: USER_A,
        item_id: ITEM_BEAT,
        item_type: "beat",
        status: "completed",
        license_type: "Exclusive",
    }],
    USER_A,
    "beat",
    ITEM_BEAT,
    "Exclusive",
);
assert.equal(beatOk.ok, true);

const beatWrongLicense = evaluate(
    [{
        user_id: USER_A,
        item_id: ITEM_BEAT,
        item_type: "beat",
        status: "completed",
        license_type: "Basic",
    }],
    USER_A,
    "beat",
    ITEM_BEAT,
    "Exclusive",
);
assert.equal(beatWrongLicense.ok, false);

const entitlementSrc = read("lib/sales-download-entitlement.ts");
assert.ok(entitlementSrc.includes('from(PURCHASE_TABLE)'));
assert.ok(entitlementSrc.includes('"SALES_STORAGE_UNAVAILABLE"'));
assert.ok(
    entitlementSrc.includes('message.includes("purchase_history")') &&
        entitlementSrc.includes('message.includes("does not exist")'),
    "503 SALES_STORAGE_UNAVAILABLE follows purchase_history read classification (not object Storage buckets)",
);

const salesDownloadRoute = read("app/api/sales/download/route.ts");
assert.ok(salesDownloadRoute.includes("authorizeSalesCatalogDownload"));
assert.ok(salesDownloadRoute.includes("resolveSongAudioStorageDownload"));
assert.ok(salesDownloadRoute.includes("requireAuthenticatedSalesUser"));
assert.ok(!salesDownloadRoute.includes("evaluateSongAudioPlaybackAccess"));
const authOrder = salesDownloadRoute.indexOf("authorizeSalesCatalogDownload");
const storageOrder = salesDownloadRoute.indexOf("resolveSalesItemTrustedStoragePath");
assert.ok(authOrder >= 0 && storageOrder > authOrder, "purchase_history gate runs before storage path resolution");

const audioRoute = read("app/api/audio/route.ts");
assert.ok(audioRoute.includes("evaluateSongAudioPlaybackAccess"));
assert.ok(!audioRoute.includes("authorizeSalesCatalogDownload"));

const salesCatalog = read("lib/sales-catalog.ts");
assert.ok(salesCatalog.includes("buildSalesDownloadApiUrl"));
assert.ok(!salesCatalog.includes("buildCatalogAudioApiDeliveryUrl"));

const url = salesUrl.buildSalesDownloadApiUrl({ itemType: "beat", itemId: ITEM_BEAT, licenseType: "Basic" });
assert.ok(url.startsWith("/api/sales/download?"));
assert.ok(url.includes("licenseType=Basic"));

const PROD_REF = "aehuszoadgqtbkxsliyy";
process.env.NEXT_PUBLIC_SUPABASE_URL = `https://${PROD_REF}.supabase.co`;
assert.equal(songPolicy.isPrivateSongsBucketPlaybackRequired(), true);
const playbackOnly = catalog.buildCatalogAudioApiDeliveryUrl({
    songId: ITEM_SONG,
    storagePath: "u/x.mp3",
    audioUrl: "",
});
assert.ok(playbackOnly.startsWith("/api/audio?"));
assert.ok(!salesUrl.buildSalesDownloadApiUrl({ itemType: "song", itemId: ITEM_SONG }).includes("/object/public/"));

const ringtoneRoute = read("app/api/ringtones/download/[ticket]/route.ts");
assert.ok(ringtoneRoute.includes("RINGTONE_STORAGE_BUCKETS"));
assert.ok(!ringtoneRoute.includes("/api/sales/download"));

console.log("sales-download-entitlement.test.mjs PASS");