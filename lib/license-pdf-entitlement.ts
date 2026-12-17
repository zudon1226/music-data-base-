/**
 * License PDF list/export entitlement via purchase_history (paid) or free-* transaction ids.
 * No partial-refund policy; ambiguous paid rows fail closed.
 */

import { isUuid } from "@/lib/server-supabase";

export const FREE_LICENSE_TRANSACTION_PREFIX = "free-";

export type LicenseRecordEntitlementRow = {
    user_id: string;
    transaction_id?: string | null;
    price_cents?: number | null;
};

export type PurchaseHistoryStatusRow = {
    id: string;
    user_id: string;
    status: string;
};

export function isFreeLicenseTransactionId(transactionId: string) {
    const value = String(transactionId || "").trim().toLowerCase();
    return value.startsWith(FREE_LICENSE_TRANSACTION_PREFIX);
}

/** Paid beat licenses use purchase_history.id as transaction_id (UUID). */
export function parsePaidLicensePurchaseTransactionId(transactionId: string) {
    const raw = String(transactionId || "").trim();
    if (!raw || isFreeLicenseTransactionId(raw)) return null;
    return isUuid(raw) ? raw : null;
}

export function collectPaidLicensePurchaseIds(rows: LicenseRecordEntitlementRow[]) {
    const ids = new Set<string>();
    for (const row of rows) {
        const purchaseId = parsePaidLicensePurchaseTransactionId(String(row.transaction_id || ""));
        if (purchaseId) ids.add(purchaseId);
    }
    return [...ids];
}

export type LicenseListVisibilityResult = {
    include: boolean;
    reason: string;
};

/**
 * Whether a license row may appear in GET /api/licenses (PDF eligibility on list).
 */
export function evaluateLicenseRecordListVisibility(input: {
    row: LicenseRecordEntitlementRow;
    userId: string;
    purchaseById: Map<string, PurchaseHistoryStatusRow>;
    purchaseLookupFailed: boolean;
}): LicenseListVisibilityResult {
    const rowUserId = String(input.row.user_id || "");
    const viewerId = String(input.userId || "");
    if (!viewerId || rowUserId !== viewerId) {
        return { include: false, reason: "user_scope" };
    }

    const transactionId = String(input.row.transaction_id || "").trim();
    if (isFreeLicenseTransactionId(transactionId)) {
        return { include: true, reason: "free_license" };
    }

    const purchaseId = parsePaidLicensePurchaseTransactionId(transactionId);
    if (!purchaseId) {
        if (Number(input.row.price_cents || 0) > 0) {
            return { include: false, reason: "ambiguous_paid_transaction_id" };
        }
        return { include: false, reason: "ambiguous_transaction_id" };
    }

    if (input.purchaseLookupFailed) {
        return { include: false, reason: "purchase_lookup_failed" };
    }

    const purchase = input.purchaseById.get(purchaseId);
    if (!purchase) {
        return { include: false, reason: "purchase_not_found" };
    }
    if (String(purchase.user_id) !== viewerId) {
        return { include: false, reason: "purchase_user_mismatch" };
    }
    if (String(purchase.status) === "completed") {
        return { include: true, reason: "paid_completed" };
    }

    return { include: false, reason: `purchase_status_${purchase.status}` };
}

export function filterLicenseRowsForCompletedPurchaseEntitlement(input: {
    rows: LicenseRecordEntitlementRow[];
    userId: string;
    purchases: PurchaseHistoryStatusRow[];
    purchaseLookupFailed: boolean;
}) {
    const purchaseById = new Map(input.purchases.map((row) => [String(row.id), row]));
    const visible: LicenseRecordEntitlementRow[] = [];
    const withheld: { reason: string; count: number }[] = [];
    const reasonCounts = new Map<string, number>();

    for (const row of input.rows) {
        const decision = evaluateLicenseRecordListVisibility({
            row,
            userId: input.userId,
            purchaseById,
            purchaseLookupFailed: input.purchaseLookupFailed,
        });
        if (decision.include) {
            visible.push(row);
        }
        else {
            reasonCounts.set(decision.reason, (reasonCounts.get(decision.reason) || 0) + 1);
        }
    }

    for (const [reason, count] of reasonCounts) {
        withheld.push({ reason, count });
    }

    return { rows: visible, withheld };
}

/** Pairs for license row deletion on full refund (transaction_id = purchase id). */
export function buildLicenseRevocationPairsForPurchaseIds(
    purchaseRows: { id: string; user_id: string }[],
) {
    const pairs: { purchaseId: string; userId: string }[] = [];
    for (const row of purchaseRows) {
        const purchaseId = String(row.id || "").trim();
        const userId = String(row.user_id || "").trim();
        if (!isUuid(purchaseId) || !isUuid(userId)) continue;
        pairs.push({ purchaseId, userId });
    }
    return pairs;
}