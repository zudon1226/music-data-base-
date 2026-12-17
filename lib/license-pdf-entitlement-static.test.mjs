/**
 * Phase 10R.9 — static policy/schema evidence for license PDF vs purchase refund (no runtime DB).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel) {
    return readFileSync(join(root, rel), "utf8");
}

const fulfillment = read("lib/sales-payment-fulfillment.ts");
const licensesRoute = read("app/api/licenses/route.ts");
const refundSync = read("lib/sales-refund-entitlement-sync.ts");
const page = read("app/page.tsx");
const licenseMigration = read("supabase/migrations/202606080003_phase5b_licensing_system.sql");

assert.ok(fulfillment.includes("transaction_id: purchase.id"), "paid license rows bind transaction_id to purchase_history.id");
assert.ok(licensesRoute.includes("purchase_history"), "GET /api/licenses checks purchase entitlement");
assert.ok(refundSync.includes("removeLicenseRowsForRefundedPurchases"), "refund sync revokes license rows by transaction_id");
assert.ok(licensesRoute.includes("filterLicenseRowsForCompletedPurchaseEntitlement"));
assert.ok(page.includes("function downloadLicensePdf"), "PDF bytes generated client-side");
assert.ok(page.includes("createObjectURL"), "PDF download uses browser blob URL, not Storage");
assert.ok(page.includes("downloadVaultLicense"), "vault license button bypasses dedicated PDF API");
assert.ok(page.includes("License requires a completed purchase"), "paid vault license does not synthesize PDF client-side");
assert.ok(page.includes("Paid beat licenses require checkout"), "beat catalog does not synthesize paid PDF client-side");
assert.ok(page.includes("replaceLicenseRecordsForUserFromApi"), "license reload replaces server-filtered rows for user");
assert.ok(page.includes("Paid license PDF requires a completed purchase"), "paid PDF download re-checks entitlement API");
assert.ok(licenseMigration.includes("transaction_id text"), "schema stores purchase link as text, not FK");
assert.ok(!licenseMigration.includes("purchase_id"), "no purchase_id column on license_records");

const salesDownload = read("app/api/sales/download/route.ts");
assert.ok(salesDownload.includes("authorizeSalesCatalogDownload"), "audio bytes gated by purchase_history");

console.log("license-pdf-entitlement-static.test.mjs PASS");