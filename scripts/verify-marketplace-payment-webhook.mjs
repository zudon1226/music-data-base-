/**
 * Marketplace / Connect webhook verification (Group 4 Connect scope + existing marketplace flows).
 * Usage: node scripts/verify-marketplace-payment-webhook.mjs
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function record(name, passed, detail = "") {
    console.log(`${passed ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
    if (!passed) process.exitCode = 1;
}

function read(rel) {
    return existsSync(join(root, rel)) ? readFileSync(join(root, rel), "utf8") : "";
}

const webhook = read("lib/marketplace-stripe-webhook.ts");
const webhookRoute = read("app/api/marketplace/webhooks/stripe/route.ts");
const fulfillment = read("lib/sales-payment-fulfillment.ts");
const earnings = read("lib/creator-earnings.ts");
const salesCheckout = read("lib/sales-stripe-checkout.ts");

record("marketplace webhook route exists", webhookRoute.includes("processMarketplaceStripeWebhook"));
record("webhook verifies stripe signature", webhook.includes("verifyMarketplaceStripeSignature"));
record("marketplace webhook secret separated", webhook.includes("stripeMarketplaceWebhookSecret"));
record("marketplace route marketplace webhook gate", webhookRoute.includes("isStripeMarketplaceWebhookConfigured"));
record("connect idempotency retry guard", webhook.includes("isConnectStatusSyncEvent"));
record("sales flow fulfillment", webhook.includes("sales_pending_checkout") && fulfillment.includes("completePendingSalesFromStripeSession"));
record("sales grants vault entitlements", fulfillment.includes("grantEntitlementsForCompletedPurchases"));
record("ringtone flow confirmation", webhook.includes("ringtone_purchase_checkout") && webhook.includes("confirmRingtonePurchasePayment"));
record("creator earnings from sales", earnings.includes("recordCreatorSaleEarnings"));
record("creator earnings from ringtones", earnings.includes("recordRingtonePurchaseEarnings"));
record("webhook idempotency table", webhook.includes("sales_payment_events"));
record("connect account.updated webhook", webhook.includes('eventType.startsWith("account.")'));
record("connect capability.updated webhook", webhook.includes("capability.updated") && webhook.includes("applyConnectCapabilityWebhook"));
record("connect transfer webhook", webhook.includes('eventType.startsWith("transfer.")'));
record("connect payout webhook", webhook.includes('eventType.startsWith("payout."'));
record("charge.refunded entitlement + earnings", webhook.includes("revokeCompletedSalesPurchasesForStripeRefund") && webhook.includes("reverseSalesEarningsForRefundedPurchases"));
record("earnings duplicate guard", earnings.includes("duplicate: true"));
record("sales checkout metadata flow preserved", salesCheckout.includes("sales_pending_checkout"));
const SPONSOR_MARKER = "SPONSOR_CHECKOUT_FLOW";
record("connect retry idempotency guard", webhook.includes("isConnectStatusSyncEvent") && webhook.includes("!idempotencyInserted && !isConnectStatusSyncEvent"));

const chargeRefundedIdx = webhook.indexOf('if (eventType === "charge.refunded")');
const sponsorRefundBranchIdx = chargeRefundedIdx >= 0
    ? webhook.indexOf("if (isSponsorFlowMetadata(metadata))", chargeRefundedIdx)
    : -1;
const salesRevokeIdx = chargeRefundedIdx >= 0
    ? webhook.indexOf("revokeCompletedSalesPurchasesForStripeRefund", chargeRefundedIdx)
    : -1;
const sponsorRefundSlice = sponsorRefundBranchIdx >= 0 && salesRevokeIdx > sponsorRefundBranchIdx
    ? webhook.slice(sponsorRefundBranchIdx, salesRevokeIdx)
    : "";
record(
    "charge.refunded sponsor branch before marketplace revoke",
    chargeRefundedIdx >= 0 && sponsorRefundBranchIdx > chargeRefundedIdx && salesRevokeIdx > sponsorRefundBranchIdx,
);
record(
    "sponsor refund uses handleSponsorRefund only",
    sponsorRefundSlice.includes("handleSponsorRefund")
        && !sponsorRefundSlice.includes("revokeCompletedSalesPurchasesForStripeRefund")
        && !sponsorRefundSlice.includes("reverseSalesEarningsForRefundedPurchases"),
);
record(
    "sponsor checkout completion preserved",
    webhook.includes("completeSponsorPaymentFromStripeSession") && webhook.includes(SPONSOR_MARKER),
);
record("sponsor metadata gate helper", webhook.includes("isSponsorFlowMetadata"));
record(
    "connect handlers isolated from sales refund revoke",
    webhook.indexOf("revokeCompletedSalesPurchasesForStripeRefund") > webhook.lastIndexOf('eventType.startsWith("payout.")'),
);

if (process.exitCode) {
    console.error("\nMarketplace payment webhook verification failed.");
    process.exit(process.exitCode);
}
console.log("\nMarketplace payment webhook verification passed.");
