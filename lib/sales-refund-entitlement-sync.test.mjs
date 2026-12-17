/**
 * Marketplace refund entitlement sync (10R.6).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const jiti = require("jiti")(import.meta.url, { alias: { "@": repoRoot } });

const sync = jiti("./sales-refund-entitlement-sync.ts");
const entitlement = jiti("./sales-download-entitlement.ts");

const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const PI = "pi_test_12345";

function read(rel) {
    return readFileSync(join(repoRoot, rel), "utf8");
}

assert.equal(sync.isStripeChargeFullyRefunded({ amount: 1000, amount_refunded: 1000 }), true);
assert.equal(sync.isStripeChargeFullyRefunded({ refunded: true, amount: 500, amount_refunded: 100 }), true);
assert.equal(sync.isStripeChargeFullyRefunded({ amount: 1000, amount_refunded: 500 }), false);

const full = sync.selectCompletedPurchasesForFullRefund({
    paymentIntentId: PI,
    metadataPurchaseIds: [],
    completedRows: [
        { id: P1, user_id: USER_A, status: "completed", payment_provider: "stripe", provider_payment_intent_id: PI },
        { id: P2, user_id: USER_A, status: "completed", payment_provider: "stripe", provider_payment_intent_id: PI },
    ],
});
assert.deepEqual(full.purchaseIds.sort(), [P1, P2].sort());

const onePurchaseNotSibling = sync.selectCompletedPurchasesForFullRefund({
    paymentIntentId: PI,
    metadataPurchaseIds: [P1],
    completedRows: [
        { id: P1, user_id: USER_A, status: "completed", payment_provider: "stripe", provider_payment_intent_id: PI },
        { id: P2, user_id: USER_A, status: "completed", payment_provider: "stripe", provider_payment_intent_id: "pi_other" },
    ],
});
assert.deepEqual(onePurchaseNotSibling.purchaseIds, [P1]);

const mismatch = sync.selectCompletedPurchasesForFullRefund({
    paymentIntentId: "pi_other",
    metadataPurchaseIds: [P1],
    completedRows: [
        { id: P1, user_id: USER_A, status: "completed", payment_provider: "stripe", provider_payment_intent_id: PI },
    ],
});
assert.equal(mismatch.ok, false);
assert.equal(mismatch.code, "PURCHASE_PAYMENT_MISMATCH");

const ambiguousMetaTwoRows = sync.selectCompletedPurchasesForFullRefund({
    paymentIntentId: "",
    metadataPurchaseIds: [P1, P2],
    completedRows: [
        { id: P1, user_id: USER_A, status: "completed", payment_provider: "stripe", provider_payment_intent_id: PI },
        { id: P2, user_id: USER_B, status: "completed", payment_provider: "stripe", provider_payment_intent_id: "pi_other" },
    ],
});
assert.deepEqual(ambiguousMetaTwoRows.purchaseIds.sort(), [P1, P2].sort());

const metaUnboundRequiresNoConflictingPi = sync.selectCompletedPurchasesForFullRefund({
    paymentIntentId: PI,
    metadataPurchaseIds: [P1],
    completedRows: [
        { id: P1, user_id: USER_A, status: "completed", payment_provider: "stripe", provider_payment_intent_id: null },
    ],
});
assert.deepEqual(metaUnboundRequiresNoConflictingPi.purchaseIds, [P1]);

const pendingIgnored = sync.selectCompletedPurchasesForFullRefund({
    paymentIntentId: PI,
    metadataPurchaseIds: [],
    completedRows: [
        { id: P1, user_id: USER_A, status: "pending", payment_provider: "stripe", provider_payment_intent_id: PI },
    ],
});
assert.equal(pendingIgnored.purchaseIds.length, 0);

const idempotentRevokeShape = sync.selectCompletedPurchasesForFullRefund({
    paymentIntentId: PI,
    metadataPurchaseIds: [P1],
    completedRows: [
        { id: P1, user_id: USER_A, status: "refunded", payment_provider: "stripe", provider_payment_intent_id: PI },
    ],
});
assert.equal(idempotentRevokeShape.purchaseIds.length, 0);

const noMatch = sync.selectCompletedPurchasesForFullRefund({
    paymentIntentId: "pi_unknown",
    metadataPurchaseIds: [],
    completedRows: [],
});
assert.equal(noMatch.purchaseIds.length, 0);

const refundedDenied = entitlement.evaluatePurchaseRowsForSalesDownload({
    rows: [{ user_id: USER_A, item_id: "item", item_type: "song", status: "refunded" }],
    authenticatedUserId: USER_A,
    itemId: "item",
    itemType: "song",
});
assert.equal(refundedDenied.ok, false);

const completedOk = entitlement.evaluatePurchaseRowsForSalesDownload({
    rows: [{ user_id: USER_A, item_id: "item", item_type: "song", status: "completed" }],
    authenticatedUserId: USER_A,
    itemId: "item",
    itemType: "song",
});
assert.equal(completedOk.ok, true);

const webhook = read("lib/marketplace-stripe-webhook.ts");
assert.ok(webhook.includes("revokeCompletedSalesPurchasesForStripeRefund"));
assert.ok(webhook.includes("reverseSalesEarningsForRefundedPurchases"));
assert.ok(!webhook.includes("reverseCreatorEarningsForSource({"));
const chargeRefundedIdx = webhook.indexOf('if (eventType === "charge.refunded")');
const sponsorBranchIdx = webhook.indexOf("if (isSponsorFlowMetadata(metadata))", chargeRefundedIdx);
const salesRevokeIdx = webhook.indexOf("revokeCompletedSalesPurchasesForStripeRefund", chargeRefundedIdx);
assert.ok(chargeRefundedIdx >= 0 && sponsorBranchIdx > chargeRefundedIdx && salesRevokeIdx > sponsorBranchIdx);
const sponsorSlice = webhook.slice(sponsorBranchIdx, salesRevokeIdx);
assert.ok(sponsorSlice.includes("handleSponsorRefund"));
assert.ok(!sponsorSlice.includes("revokeCompletedSalesPurchasesForStripeRefund"));

const fulfillment = read("lib/sales-payment-fulfillment.ts");
assert.ok(fulfillment.includes("blockedRefunded"));

const audioRoute = read("app/api/audio/route.ts");
assert.ok(audioRoute.includes("evaluateSongAudioPlaybackAccess"));
assert.ok(!audioRoute.includes("revokeCompletedSalesPurchasesForStripeRefund"));

const ringtone = read("lib/ringtone-purchase.ts");
assert.ok(ringtone.includes("confirmRingtonePurchasePayment"));
assert.ok(!ringtone.includes("sales-refund-entitlement-sync"));

const refundSyncSrc = read("lib/sales-refund-entitlement-sync.ts");
assert.ok(refundSyncSrc.includes("removeLicenseRowsForRefundedPurchases"));
assert.ok(refundSyncSrc.includes("licensesRemoved"));

const pdfEnt = jiti("./license-pdf-entitlement.ts");
assert.equal(
    pdfEnt.evaluateLicenseRecordListVisibility({
        row: { user_id: USER_A, transaction_id: P1, price_cents: 100 },
        userId: USER_A,
        purchaseById: new Map([[P1, { id: P1, user_id: USER_A, status: "refunded" }]]),
        purchaseLookupFailed: false,
    }).include,
    false,
);
assert.equal(sync.isStripeChargeFullyRefunded({ amount: 1000, amount_refunded: 500 }), false);

assert.deepEqual(
    pdfEnt.buildLicenseRevocationPairsForPurchaseIds([{ id: P1, user_id: USER_A }]),
    [{ purchaseId: P1, userId: USER_A }],
);
assert.equal(
    pdfEnt.evaluateLicenseRecordListVisibility({
        row: { user_id: USER_A, transaction_id: "free-abc", price_cents: 0 },
        userId: USER_A,
        purchaseById: new Map(),
        purchaseLookupFailed: false,
    }).include,
    true,
);

assert.ok(refundSyncSrc.includes('reason: "partial_refund"'));
assert.ok(refundSyncSrc.match(/licensesRemoved:\s*0[\s\S]*?partial_refund|partial_refund[\s\S]*?licensesRemoved:\s*0/));

console.log("sales-refund-entitlement-sync.test.mjs PASS");