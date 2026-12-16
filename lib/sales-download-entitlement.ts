/**
 * Purchase-bound sales download authorization (not catalog playback).
 */

import { resolveTrustedSongStoragePath } from "@/lib/catalog-audio-delivery-url";
import {
    normalizeSalesItemType,
    normalizeSalesLicenseType,
    type SalesItemType,
} from "@/lib/sales-catalog";
import { getErrorMessage, getSupabaseServerClient, isUuid } from "@/lib/server-supabase";

const PURCHASE_TABLE = "purchase_history";

export type PurchaseEntitlementRow = {
    id?: string;
    user_id: string;
    item_id: string;
    item_type: string;
    status: string;
    license_type?: string | null;
};

export const SALES_DOWNLOAD_ALLOWED_STATUSES = new Set(["completed"]);

const SALES_DOWNLOAD_DENIED_STATUSES = new Set(["pending", "refunded", "cancelled", "failed"]);

/**
 * Pure entitlement decision from purchase_history rows (tests).
 */
export function evaluatePurchaseRowsForSalesDownload(input: {
    rows: PurchaseEntitlementRow[];
    authenticatedUserId: string;
    itemId: string;
    itemType: SalesItemType;
    licenseType?: string;
}) {
    const userId = String(input.authenticatedUserId || "").trim();
    const itemId = String(input.itemId || "").trim();
    const licenseType = input.itemType === "beat"
        ? (normalizeSalesLicenseType(input.licenseType) || "")
        : "";

    const scoped = input.rows.filter((row) => {
        if (String(row.user_id) !== userId) return false;
        if (String(row.item_id) !== itemId) return false;
        if (String(row.item_type) !== input.itemType) return false;
        if (input.itemType === "beat" && licenseType) {
            const rowLicense = normalizeSalesLicenseType(row.license_type) || String(row.license_type || "");
            return rowLicense === licenseType;
        }
        return true;
    });

    const completed = scoped.find((row) => SALES_DOWNLOAD_ALLOWED_STATUSES.has(String(row.status)));
    if (completed) {
        return { ok: true as const, purchaseId: String(completed.id || "") };
    }

    if (scoped.some((row) => String(row.status) === "pending")) {
        return {
            ok: false as const,
            status: 403 as const,
            code: "PAYMENT_CONFIRMATION_REQUIRED" as const,
            error: "Download unlocks after verified payment confirmation.",
        };
    }

    if (scoped.some((row) => SALES_DOWNLOAD_DENIED_STATUSES.has(String(row.status)))) {
        return {
            ok: false as const,
            status: 403 as const,
            code: "ENTITLEMENT_REVOKED" as const,
            error: "Purchase is not eligible for download.",
        };
    }

    return {
        ok: false as const,
        status: 403 as const,
        code: "PURCHASE_REQUIRED" as const,
        error: "No completed purchase found for this item.",
    };
}

export async function authorizeSalesCatalogDownload(input: {
    userId: string;
    itemId: string;
    itemType: unknown;
    licenseType?: unknown;
}) {
    const itemType = normalizeSalesItemType(input.itemType);
    const itemId = String(input.itemId || "").trim();
    const userId = String(input.userId || "").trim();

    if (!userId) {
        return { ok: false as const, status: 401 as const, code: "UNAUTHORIZED" as const, error: "Authentication required." };
    }
    if (!itemType) {
        return { ok: false as const, status: 400 as const, code: "INVALID_ITEM" as const, error: "Invalid sales item type." };
    }
    if (!itemId) {
        return { ok: false as const, status: 400 as const, code: "INVALID_ITEM" as const, error: "Sales item id is required." };
    }
    if (itemType === "album") {
        return { ok: false as const, status: 400 as const, code: "NO_AUDIO" as const, error: "Album package download is not available for this item." };
    }
    if (!isUuid(itemId)) {
        return { ok: false as const, status: 400 as const, code: "INVALID_ITEM" as const, error: "Invalid item id." };
    }
    if (itemType === "beat" && !normalizeSalesLicenseType(input.licenseType)) {
        return {
            ok: false as const,
            status: 400 as const,
            code: "LICENSE_REQUIRED" as const,
            error: "Beat download requires a valid license type.",
        };
    }

    const licenseType = itemType === "beat" ? normalizeSalesLicenseType(input.licenseType) || "" : "";

    const supabase = getSupabaseServerClient();
    let query = supabase
        .from(PURCHASE_TABLE)
        .select("id,user_id,item_id,item_type,status,license_type")
        .eq("user_id", userId)
        .eq("item_id", itemId)
        .eq("item_type", itemType);
    if (itemType === "beat" && licenseType) {
        query = query.eq("license_type", licenseType);
    }
    const { data, error } = await query.order("purchased_at", { ascending: false });
    if (error) {
        const message = getErrorMessage(error).toLowerCase();
        if (message.includes("purchase_history") || message.includes("does not exist")) {
            return {
                ok: false as const,
                status: 503 as const,
                code: "SALES_STORAGE_UNAVAILABLE" as const,
                error: "Sales purchase records are not available.",
            };
        }
        return { ok: false as const, status: 500 as const, code: "ENTITLEMENT_CHECK_FAILED" as const, error: getErrorMessage(error) };
    }

    return evaluatePurchaseRowsForSalesDownload({
        rows: (data || []) as PurchaseEntitlementRow[],
        authenticatedUserId: userId,
        itemId,
        itemType,
        licenseType,
    });
}

export async function resolveSalesItemTrustedStoragePath(input: {
    itemId: string;
    itemType: SalesItemType;
}) {
    const supabase = getSupabaseServerClient();
    if (input.itemType === "song") {
        const { data, error } = await supabase
            .from("songs")
            .select("id,storage_path,audio_url")
            .eq("id", input.itemId)
            .maybeSingle();
        if (error) return { ok: false as const, status: 500, error: getErrorMessage(error) };
        if (!data) return { ok: false as const, status: 404, error: "Song not found." };
        const storagePath = resolveTrustedSongStoragePath(data.storage_path, data.audio_url);
        if (!storagePath) {
            return { ok: false as const, status: 404, code: "MISSING_PATH", error: "Song audio storage is not available." };
        }
        return { ok: true as const, storagePath, songId: String(data.id) };
    }

    const { data: beat, error: beatError } = await supabase
        .from("producer_beats")
        .select("id,song_id,storage_path,audio_url")
        .eq("id", input.itemId)
        .maybeSingle();
    if (beatError) return { ok: false as const, status: 500, error: getErrorMessage(beatError) };
    if (!beat) return { ok: false as const, status: 404, error: "Beat not found." };

    let storagePath = resolveTrustedSongStoragePath(beat.storage_path, beat.audio_url);
    const songId = String(beat.song_id || "").trim();
    if (!storagePath && songId && isUuid(songId)) {
        const { data: song, error: songError } = await supabase
            .from("songs")
            .select("storage_path,audio_url")
            .eq("id", songId)
            .maybeSingle();
        if (songError) return { ok: false as const, status: 500, error: getErrorMessage(songError) };
        if (song) {
            storagePath = resolveTrustedSongStoragePath(song.storage_path, song.audio_url);
        }
    }
    if (!storagePath) {
        return { ok: false as const, status: 404, code: "MISSING_PATH", error: "Beat audio storage is not available." };
    }
    return { ok: true as const, storagePath, songId: songId || undefined };
}