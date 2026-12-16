/**
 * Stripe secret-key safety guards for Connect and customer checkout paths.
 * Aborts before Stripe API calls when policy blocks live keys.
 */

function parseExplicitAllowEnv(name: string) {
    const normalized = String(process.env[name] || "").trim().toLowerCase();
    return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on";
}

/** True when STRIPE_SECRET_KEY uses a live restricted/secret prefix. */
export function isStripeSecretKeyLive() {
    const secret = String(process.env.STRIPE_SECRET_KEY || "").trim();
    return secret.startsWith("sk_live_") || secret.startsWith("rk_live_");
}

/**
 * Customer-initiated checkout (subscription, sales, ringtone, sponsor) may use live keys only when
 * STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE is explicitly enabled (full launch). Unset during public beta.
 */
export function isStripeCustomerCheckoutLiveKeyBlocked() {
    if (!isStripeSecretKeyLive()) return false;
    return !parseExplicitAllowEnv("STRIPE_CUSTOMER_CHECKOUT_ALLOW_LIVE");
}

/** Throws before customer checkout Stripe calls when live keys are blocked for checkout. */
export function assertStripeCustomerCheckoutModeSafe(context = "Stripe customer checkout") {
    if (isStripeCustomerCheckoutLiveKeyBlocked()) {
        throw new Error(
            `${context} blocked: live Stripe secret keys are not enabled for customer checkout.`,
        );
    }
}

export type StripeCheckoutLiveBlockedResult = {
    ok: false;
    status: 503;
    code: "STRIPE_LIVE_CHECKOUT_BLOCKED";
    error: string;
};

/** Structured denial for checkout modules that return { ok: false } instead of throwing. */
export function stripeCustomerCheckoutLiveBlockedResult(
    context = "Stripe customer checkout",
): StripeCheckoutLiveBlockedResult | null {
    if (!isStripeCustomerCheckoutLiveKeyBlocked()) return null;
    return {
        ok: false,
        status: 503,
        code: "STRIPE_LIVE_CHECKOUT_BLOCKED",
        error: `${context} blocked: live Stripe secret keys are not enabled for customer checkout.`,
    };
}

/** Throws when STRIPE_SECRET_KEY is a live key (Connect paths — no launch override). Safe no-op when unset or TEST. */
export function assertStripeTestModeOnly(context = "Stripe operation") {
    if (isStripeSecretKeyLive()) {
        throw new Error(`${context} blocked: live Stripe keys are not permitted in this environment.`);
    }
}