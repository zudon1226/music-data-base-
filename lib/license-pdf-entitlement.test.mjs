/**
 * License PDF entitlement (10R.10).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const jiti = require("jiti")(import.meta.url, { alias: { "@": repoRoot } });
const pdf = jiti("./license-pdf-entitlement.ts");

const USER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const P1 = "11111111-1111-4111-8111-111111111111";

assert.equal(pdf.isFreeLicenseTransactionId("free-abc"), true);
assert.equal(pdf.parsePaidLicensePurchaseTransactionId(P1), P1);
assert.equal(pdf.parsePaidLicensePurchaseTransactionId("not-a-uuid"), null);
assert.equal(pdf.parsePaidLicensePurchaseTransactionId("free-x"), null);

const purchases = new Map([[P1, { id: P1, user_id: USER, status: "completed" }]]);
const paidOk = pdf.evaluateLicenseRecordListVisibility({
    row: { user_id: USER, transaction_id: P1, price_cents: 100 },
    userId: USER,
    purchaseById: purchases,
    purchaseLookupFailed: false,
});
assert.equal(paidOk.include, true);

const refunded = pdf.evaluateLicenseRecordListVisibility({
    row: { user_id: USER, transaction_id: P1, price_cents: 100 },
    userId: USER,
    purchaseById: new Map([[P1, { id: P1, user_id: USER, status: "refunded" }]]),
    purchaseLookupFailed: false,
});
assert.equal(refunded.include, false);

const ambiguous = pdf.evaluateLicenseRecordListVisibility({
    row: { user_id: USER, transaction_id: "legacy-unknown", price_cents: 500 },
    userId: USER,
    purchaseById: purchases,
    purchaseLookupFailed: false,
});
assert.equal(ambiguous.include, false);

const pending = pdf.evaluateLicenseRecordListVisibility({
    row: { user_id: USER, transaction_id: P1, price_cents: 100 },
    userId: USER,
    purchaseById: new Map([[P1, { id: P1, user_id: USER, status: "pending" }]]),
    purchaseLookupFailed: false,
});
assert.equal(pending.include, false);
assert.equal(pending.reason, "purchase_status_pending");

const missingPurchase = pdf.evaluateLicenseRecordListVisibility({
    row: { user_id: USER, transaction_id: P1, price_cents: 100 },
    userId: USER,
    purchaseById: new Map(),
    purchaseLookupFailed: false,
});
assert.equal(missingPurchase.include, false);
assert.equal(missingPurchase.reason, "purchase_not_found");

const emptyTxPaid = pdf.evaluateLicenseRecordListVisibility({
    row: { user_id: USER, transaction_id: "", price_cents: 200 },
    userId: USER,
    purchaseById: purchases,
    purchaseLookupFailed: false,
});
assert.equal(emptyTxPaid.include, false);

const lookupFail = pdf.evaluateLicenseRecordListVisibility({
    row: { user_id: USER, transaction_id: P1, price_cents: 100 },
    userId: USER,
    purchaseById: purchases,
    purchaseLookupFailed: true,
});
assert.equal(lookupFail.include, false);

const pairs = pdf.buildLicenseRevocationPairsForPurchaseIds([
    { id: P1, user_id: USER },
    { id: "bad", user_id: USER },
]);
assert.equal(pairs.length, 1);
assert.deepEqual(pairs[0], { purchaseId: P1, userId: USER });

const filtered = pdf.filterLicenseRowsForCompletedPurchaseEntitlement({
    rows: [
        { user_id: USER, transaction_id: `free-${P1}`, price_cents: 0 },
        { user_id: USER, transaction_id: P1, price_cents: 100 },
    ],
    userId: USER,
    purchases: [{ id: P1, user_id: USER, status: "completed" }],
    purchaseLookupFailed: false,
});
assert.equal(filtered.rows.length, 2);

const syncSrc = readFileSync(join(repoRoot, "lib/sales-refund-entitlement-sync.ts"), "utf8");
assert.ok(syncSrc.includes("removeLicenseRowsForRefundedPurchases"));
assert.ok(syncSrc.includes("licensesRemoved"));

const licensesRoute = readFileSync(join(repoRoot, "app/api/licenses/route.ts"), "utf8");
assert.ok(licensesRoute.includes("filterLicenseRowsForCompletedPurchaseEntitlement"));

const page = readFileSync(join(repoRoot, "app/page.tsx"), "utf8");
assert.ok(page.includes("License requires a completed purchase"));
assert.ok(page.includes("reloadLicenseRecordsFromApi(item.userId)"));

console.log("license-pdf-entitlement.test.mjs PASS");