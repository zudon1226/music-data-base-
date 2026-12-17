/**
 * Marketplace Stripe refund → purchase_history entitlement revocation (download gate).
 * Does not affect ringtone/subscription flows.
 */

import { getErrorMessage, getSupabaseServerClient, isUuid } from "@/lib/server-supabase";

const PURCHASE_TABLE = "purchase_history";
const VAULT_TABLE = "download_vault";
const LICENSE_TABLE = "license_records";

export type CompletedPurchaseTrustRow = {
    id: string;
    user_id: string;
    status: string;
    provider_payment_intent_id?: string | null;
    payment_provider?: string | null;
};

export function isStripeChargeFullyRefunded(charge: Record<string, unknown>) {
    if (charge.refunded === true) return true;
    const amount = Math.max(0, Number(charge.amount) || 0);
    const amountRefunded = Math.max(0, Number(charge.amount_refunded) || 0);
    if (amount <= 0) return amountRefunded > 0;
    return amountRefunded >= amount;
}

export function parseTrustedSalesPurchaseIdsFromMetadata(metadata: Record<string, string>) {
    const raw = String(metadata.purchaseIds || "").trim();
    const single = String(metadata.purchaseId || "").trim();
    const ids = raw
        ? raw.split(",").map((id) => id.trim()).filter((id) => isUuid(id))
        : single && isUuid(single)
            ? [single]
            : [];
    return [...new Set(ids)];
}

/**
 * Choose completed purchases to revoke for a full refund (pure; used in tests).
 */
export function selectCompletedPurchasesForFullRefund(input: {
    paymentIntentId: string;
    metadataPurchaseIds: string[];
    completedRows: CompletedPurchaseTrustRow[];
}) {
    const paymentIntentId = String(input.paymentIntentId || "").trim();
    const metaIds = new Set(input.metadataPurchaseIds);
    const completed = input.completedRows.filter((row) => String(row.status) === "completed");

    if (paymentIntentId) {
        const byIntent = completed.filter((row) => (
            String(row.payment_provider || "") === "stripe"
            && String(row.provider_payment_intent_id || "") === paymentIntentId
        ));
        if (byIntent.length) {
            return { ok: true as const, purchaseIds: byIntent.map((row) => row.id) };
        }
    }

    if (metaIds.size) {
        const byMeta = completed.filter((row) => metaIds.has(row.id));
        if (byMeta.length) {
            if (paymentIntentId) {
                const trusted = byMeta.filter((row) => {
                    const bound = String(row.provider_payment_intent_id || "").trim();
                    return !bound || bound === paymentIntentId;
                });
                if (trusted.length) {
                    return { ok: true as const, purchaseIds: trusted.map((row) => row.id) };
                }
                return { ok: false as const, code: "PURCHASE_PAYMENT_MISMATCH" as const, purchaseIds: [] as string[] };
            }
            return { ok: true as const, purchaseIds: byMeta.map((row) => row.id) };
        }
    }

    return { ok: true as const, purchaseIds: [] as string[] };
}

async function loadCompletedPurchasesForLookup(purchaseIds: string[], paymentIntentId: string) {
    const supabase = getSupabaseServerClient();
    if (purchaseIds.length) {
        const { data, error } = await supabase
            .from(PURCHASE_TABLE)
            .select("id,user_id,status,provider_payment_intent_id,payment_provider")
            .in("id", purchaseIds)
            .eq("status", "completed");
        if (error) throw new Error(getErrorMessage(error));
        return (data || []) as CompletedPurchaseTrustRow[];
    }
    if (paymentIntentId) {
        const { data, error } = await supabase
            .from(PURCHASE_TABLE)
            .select("id,user_id,status,provider_payment_intent_id,payment_provider")
            .eq("payment_provider", "stripe")
            .eq("provider_payment_intent_id", paymentIntentId)
            .eq("status", "completed");
        if (error) throw new Error(getErrorMessage(error));
        return (data || []) as CompletedPurchaseTrustRow[];
    }
    return [];
}

async function removeVaultRowsForPurchases(purchaseIds: string[]) {
    if (!purchaseIds.length) return;
    const supabase = getSupabaseServerClient();
    const { error } = await supabase
        .from(VAULT_TABLE)
        .delete()
        .in("purchase_id", purchaseIds);
    if (error) {
        console.warn("[sales-refund-entitlement-sync] vault cleanup failed:", getErrorMessage(error));
    }
}

export async function removeLicenseRowsForRefundedPurchases(
    pairs: { purchaseId: string; userId: string }[],
) {
    const { buildLicenseRevocationPairsForPurchaseIds } = await import("@/lib/license-pdf-entitlement");
    const trusted = buildLicenseRevocationPairsForPurchaseIds(
        pairs.map((pair) => ({ id: pair.purchaseId, user_id: pair.userId })),
    );
    if (!trusted.length) return 0;

    const supabase = getSupabaseServerClient();
    let removed = 0;
    for (const { purchaseId, userId } of trusted) {
        const { data, error } = await supabase
            .from(LICENSE_TABLE)
            .delete()
            .eq("user_id", userId)
            .eq("transaction_id", purchaseId)
            .select("id");
        if (error) {
            console.warn("[sales-refund-entitlement-sync] license cleanup failed:", getErrorMessage(error));
            continue;
        }
        removed += (data || []).length;
    }
    return removed;
}

export async function revokeCompletedSalesPurchasesForStripeRefund(input: {
    chargeObject: Record<string, unknown>;
    metadata: Record<string, string>;
    providerEventId?: string;
}) {
    if (!isStripeChargeFullyRefunded(input.chargeObject)) {
        return {
            ok: true as const,
            skipped: true as const,
            reason: "partial_refund",
            purchaseIds: [] as string[],
            revoked: 0,
            licensesRemoved: 0,
        };
    }

    const paymentIntentId = String(input.chargeObject.payment_intent || "").trim();
    const metadataPurchaseIds = parseTrustedSalesPurchaseIdsFromMetadata(input.metadata);
    const completedRows = await loadCompletedPurchasesForLookup(metadataPurchaseIds, paymentIntentId);
    const licenseRevocationPairs = completedRows.map((row) => ({
        purchaseId: row.id,
        userId: row.user_id,
    }));
    const selected = selectCompletedPurchasesForFullRefund({
        paymentIntentId,
        metadataPurchaseIds,
        completedRows,
    });

    if (!selected.ok) {
        return {
            ok: true as const,
            ignored: true as const,
            reason: selected.code,
            purchaseIds: [] as string[],
            revoked: 0,
            licensesRemoved: 0,
        };
    }

    const purchaseIds = selected.purchaseIds;
    if (!purchaseIds.length) {
        return {
            ok: true as const,
            ignored: true as const,
            reason: "no_matching_completed_purchases",
            purchaseIds: [] as string[],
            revoked: 0,
            licensesRemoved: 0,
        };
    }

    const supabase = getSupabaseServerClient();
    const { data: updated, error } = await supabase
        .from(PURCHASE_TABLE)
        .update({ status: "refunded" })
        .in("id", purchaseIds)
        .eq("status", "completed")
        .select("id");
    if (error) {
        throw new Error(getErrorMessage(error));
    }

    const revokedIds = (updated || []).map((row) => String((row as { id: string }).id));
    await removeVaultRowsForPurchases(revokedIds);

    const pairsForLicenses = licenseRevocationPairs.filter((pair) => revokedIds.includes(pair.purchaseId));
    const licensesRemoved = await removeLicenseRowsForRefundedPurchases(pairsForLicenses);

    return {
        ok: true as const,
        purchaseIds: revokedIds.length ? revokedIds : purchaseIds,
        revoked: revokedIds.length,
        licensesRemoved,
        idempotent: revokedIds.length === 0 && purchaseIds.length > 0,
        providerEventId: input.providerEventId || "",
    };
}

export async function reverseSalesEarningsForRefundedPurchases(
    purchaseIds: string[],
    providerEventId: string,
) {
    const { reverseCreatorEarningsForSource } = await import("@/lib/creator-earnings-reversal");
    let reversed = 0;
    for (const purchaseId of purchaseIds) {
        if (!isUuid(purchaseId)) continue;
        const result = await reverseCreatorEarningsForSource({
            sourceId: purchaseId,
            reason: "charge.refunded",
            providerEventId,
        });
        reversed += result.reversed;
    }
    return reversed;
}