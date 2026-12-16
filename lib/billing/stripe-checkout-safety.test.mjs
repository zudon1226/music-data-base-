/**
 * Checkout defense-in-depth + webhook contract tests (mocked env only; no Stripe HTTP).
 * Run: node --import ./scripts/register-beta-lock-route-harness.mjs lib/billing/stripe-checkout-safety.test.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const saved = {
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE: process.env.STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE,
    NEXT_PUBLIC_PUBLIC_BETA_PAID_SALES_CHECKOUT_LOCKED: process.env.NEXT_PUBLIC_PUBLIC_BETA_PAID_SALES_CHECKOUT_LOCKED,
    NEXT_PUBLIC_PUBLIC_BETA_PAID_SUBSCRIPTION_CHECKOUT_LOCKED:
        process.env.NEXT_PUBLIC_PUBLIC_BETA_PAID_SUBSCRIPTION_CHECKOUT_LOCKED,
    NEXT_PUBLIC_PUBLIC_BETA_PAID_RINGTONE_PURCHASES_LOCKED:
        process.env.NEXT_PUBLIC_PUBLIC_BETA_PAID_RINGTONE_PURCHASES_LOCKED,
    NEXT_PUBLIC_PUBLIC_BETA_SPONSOR_CHECKOUT_LOCKED:
        process.env.NEXT_PUBLIC_PUBLIC_BETA_SPONSOR_CHECKOUT_LOCKED,
};

function setEnv(key, value) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
}

function restoreEnv() {
    for (const [key, value] of Object.entries(saved)) setEnv(key, value);
}

const {
    isStripeCustomerCheckoutLiveKeyBlocked,
    assertStripeCustomerCheckoutModeSafe,
    stripeCustomerCheckoutLiveBlockedResult,
    assertStripeTestModeOnly,
} = await import("./stripe-safety.ts");

const { isPublicBetaPaidSalesCheckoutLocked } = await import("../public-beta-sales-checkout.ts");
const { assertPaidSubscriptionCheckoutAllowed } = await import("../public-beta-subscription-checkout.ts");
const { startPaidSalesStripeCheckout } = await import("../sales-stripe-checkout.ts");

// --- stripe-safety env matrix ---
setEnv("STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE", undefined);
setEnv("STRIPE_SECRET_KEY", "sk_test_placeholder");
assert.equal(isStripeCustomerCheckoutLiveKeyBlocked(), false);
assert.equal(stripeCustomerCheckoutLiveBlockedResult(), null);
assert.doesNotThrow(() => assertStripeCustomerCheckoutModeSafe("test"));

setEnv("STRIPE_SECRET_KEY", "sk_live_placeholder_only");
assert.equal(isStripeCustomerCheckoutLiveKeyBlocked(), true);
const blocked = stripeCustomerCheckoutLiveBlockedResult("Sales");
assert.equal(blocked?.code, "STRIPE_LIVE_CHECKOUT_BLOCKED");
assert.throws(() => assertStripeCustomerCheckoutModeSafe("test"), /live Stripe secret keys/);

setEnv("STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE", "true");
assert.equal(isStripeCustomerCheckoutLiveKeyBlocked(), false);

setEnv("STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE", undefined);
assert.throws(() => assertStripeTestModeOnly("connect"), /live Stripe keys/);

setEnv("STRIPE_SECRET_KEY", undefined);
assert.doesNotThrow(() => assertStripeTestModeOnly("connect"));
setEnv("STRIPE_SECRET_KEY", "rk_live_placeholder");
assert.throws(() => assertStripeTestModeOnly("connect"), /live Stripe keys/);

// --- beta lock + live key: sales checkout never calls Stripe dep ---
setEnv("STRIPE_SECRET_KEY", "sk_live_placeholder_only");
setEnv("STRIPE_WEBHOOK_SECRET", "whsec_placeholder");
setEnv("NEXT_PUBLIC_PUBLIC_BETA_PAID_SALES_CHECKOUT_LOCKED", "true");
let stripeCalls = 0;
let inserts = 0;
const userId = "11111111-1111-4111-8111-111111111111";
const betaLockedResult = await startPaidSalesStripeCheckout(
    {
        userId,
        cartItems: [{ itemId: "22222222-2222-4222-8222-222222222222", itemType: "beat" }],
    },
    {
        isStripeConfigured: () => true,
        resolveCatalogItem: async () => ({
            ok: true,
            item: {
                itemId: "22222222-2222-4222-8222-222222222222",
                itemType: "beat",
                title: "Beat",
                priceCents: 100,
                currency: "USD",
                isFree: false,
            },
        }),
        insertPendingPurchases: async () => {
            inserts += 1;
            return { ok: false, status: 500, error: "should not insert" };
        },
        bindCheckoutSession: async () => ({ ok: true, providerBound: true }),
        createStripeSession: async () => {
            stripeCalls += 1;
            return { sessionId: "cs_test", checkoutUrl: "https://example.test" };
        },
    },
);
assert.equal(betaLockedResult.ok, false);
assert.equal(betaLockedResult.code, "SALES_CHECKOUT_LOCKED");
assert.equal(stripeCalls, 0);
assert.equal(inserts, 0);

// --- beta off + live key: blocked before Stripe ---
setEnv("NEXT_PUBLIC_PUBLIC_BETA_PAID_SALES_CHECKOUT_LOCKED", "false");
stripeCalls = 0;
inserts = 0;
const liveBlockedResult = await startPaidSalesStripeCheckout(
    {
        userId,
        cartItems: [{ itemId: "22222222-2222-4222-8222-222222222222", itemType: "beat" }],
    },
    {
        isStripeConfigured: () => true,
        resolveCatalogItem: async () => ({
            ok: true,
            item: {
                itemId: "22222222-2222-4222-8222-222222222222",
                itemType: "beat",
                title: "Beat",
                priceCents: 100,
                currency: "USD",
                isFree: false,
            },
        }),
        insertPendingPurchases: async () => {
            inserts += 1;
            return {
                ok: true,
                purchases: [{
                    id: "33333333-3333-4333-8333-333333333333",
                    user_id: userId,
                    item_id: "22222222-2222-4222-8222-222222222222",
                    item_type: "beat",
                    title: "Beat",
                    price_cents: 100,
                    currency: "USD",
                    status: "pending",
                }],
            };
        },
        bindCheckoutSession: async () => ({ ok: true, providerBound: true }),
        createStripeSession: async () => {
            stripeCalls += 1;
            return { sessionId: "cs_test", checkoutUrl: "https://example.test" };
        },
    },
);
assert.equal(liveBlockedResult.ok, false);
assert.equal(liveBlockedResult.code, "STRIPE_LIVE_CHECKOUT_BLOCKED");
assert.equal(stripeCalls, 0);
assert.equal(inserts, 0);

// --- test key + beta on: subscription gate denies ---
setEnv("STRIPE_SECRET_KEY", "sk_test_placeholder");
setEnv("NEXT_PUBLIC_PUBLIC_BETA_PAID_SUBSCRIPTION_CHECKOUT_LOCKED", "true");
const subGate = await assertPaidSubscriptionCheckoutAllowed(userId);
assert.equal(subGate.ok, false);

// --- test key + beta off sales: reaches Stripe dep when configured ---
setEnv("NEXT_PUBLIC_PUBLIC_BETA_PAID_SALES_CHECKOUT_LOCKED", "false");
stripeCalls = 0;
const testKeyOk = await startPaidSalesStripeCheckout(
    {
        userId,
        cartItems: [{ itemId: "22222222-2222-4222-8222-222222222222", itemType: "beat" }],
    },
    {
        isStripeConfigured: () => true,
        resolveCatalogItem: async () => ({
            ok: true,
            item: {
                itemId: "22222222-2222-4222-8222-222222222222",
                itemType: "beat",
                title: "Beat",
                priceCents: 100,
                currency: "USD",
                isFree: false,
            },
        }),
        insertPendingPurchases: async () => ({
            ok: true,
            purchases: [{
                id: "33333333-3333-4333-8333-333333333333",
                user_id: userId,
                item_id: "22222222-2222-4222-8222-222222222222",
                item_type: "beat",
                title: "Beat",
                price_cents: 100,
                currency: "USD",
                status: "pending",
            }],
        }),
        bindCheckoutSession: async () => ({ ok: true, providerBound: true }),
        createStripeSession: async () => {
            stripeCalls += 1;
            return { sessionId: "cs_test", checkoutUrl: "https://example.test" };
        },
    },
);
assert.equal(testKeyOk.ok, true);
assert.equal(stripeCalls, 1);

// --- missing Stripe config ---
setEnv("STRIPE_SECRET_KEY", "");
setEnv("STRIPE_WEBHOOK_SECRET", "");
setEnv("NEXT_PUBLIC_PUBLIC_BETA_PAID_SALES_CHECKOUT_LOCKED", "false");
const missingCfg = await startPaidSalesStripeCheckout(
    { userId, cartItems: [{ itemId: "22222222-2222-4222-8222-222222222222", itemType: "beat" }] },
    {
        isStripeConfigured: () => false,
        resolveCatalogItem: async () => ({ ok: false, status: 404, error: "n/a" }),
        insertPendingPurchases: async () => ({ ok: false, status: 500, error: "n/a" }),
        bindCheckoutSession: async () => ({ ok: false, status: 500, error: "n/a" }),
        createStripeSession: async () => ({ sessionId: "x", checkoutUrl: "x" }),
    },
);
assert.equal(missingCfg.ok, false);
assert.equal(missingCfg.code, "STRIPE_NOT_CONFIGURED");

// --- source order: beta before live-key guard ---
function assertOrder(file, before, after, label) {
    const src = readFileSync(path.join(root, file), "utf8");
    const i = src.indexOf(before);
    const j = src.indexOf(after);
    assert.ok(i > -1 && j > -1 && i < j, label);
}

assertOrder(
    "lib/billing/subscription-service.ts",
    "assertPaidSubscriptionCheckoutAllowed",
    "assertStripeCustomerCheckoutModeSafe",
    "subscription beta before live checkout guard",
);
assertOrder(
    "lib/ringtone-stripe-checkout.ts",
    "if (!(await canBuyerStartPaidRingtonePurchase(input.buyerId)))",
    'const liveBlocked = stripeCustomerCheckoutLiveBlockedResult("Ringtone checkout")',
    "ringtone beta before live checkout guard",
);
assertOrder(
    "lib/sponsor-stripe-checkout.ts",
    "const lock = await assertSponsorCheckoutAllowed(input.userId)",
    'const liveBlocked = stripeCustomerCheckoutLiveBlockedResult("Sponsor checkout")',
    "sponsor beta before live checkout guard",
);
assertOrder(
    "lib/sales-stripe-checkout.ts",
    "if (isPublicBetaPaidSalesCheckoutLocked())",
    'const liveBlocked = stripeCustomerCheckoutLiveBlockedResult("Sales checkout")',
    "sales beta before live checkout guard",
);

const stripeProvider = readFileSync(path.join(root, "lib/billing/providers/stripe-provider.ts"), "utf8");
assert.match(stripeProvider, /assertStripeCustomerCheckoutModeSafe/);

const marketplaceWebhook = readFileSync(path.join(root, "lib/marketplace-stripe-webhook.ts"), "utf8");
assert.match(marketplaceWebhook, /verifyMarketplaceStripeSignature/);
assert.match(marketplaceWebhook, /recordWebhookIdempotency/);
assert.match(marketplaceWebhook, /completePendingSalesFromStripeSession/);

const subWebhook = readFileSync(path.join(root, "app/api/subscriptions/webhooks/[provider]/route.ts"), "utf8");
assert.match(subWebhook, /parseWebhook/);
assert.match(subWebhook, /applySuccessfulPayment/);

restoreEnv();
console.log("stripe-checkout-safety.test.mjs passed");