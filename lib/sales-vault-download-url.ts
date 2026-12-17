/**
 * Trusted download URL for sales vault rows (never legacy `/api/audio` for paid vault delivery).
 */

import { isCatalogAudioApiDeliveryUrl } from "@/lib/catalog-audio-delivery-url";
import { normalizeSalesItemType, normalizeSalesLicenseType } from "@/lib/sales-catalog";
import { buildSalesDownloadApiUrl, isSalesDownloadApiUrl } from "@/lib/sales-download-url";

export type VaultDownloadUrlInput = {
    itemType: unknown;
    itemId: string;
    licenseType?: unknown;
    storedDownloadUrl?: string | null;
};

export function isLegacyVaultCatalogAudioDownloadUrl(storedDownloadUrl: string) {
    const stored = String(storedDownloadUrl || "").trim();
    if (!stored) return false;
    if (isCatalogAudioApiDeliveryUrl(stored)) return true;
    return stored.includes("/storage/v1/object/public/songs/");
}

/**
 * Resolve vault download surface from authoritative item metadata (not client/storage URLs).
 */
export function resolveTrustedVaultDownloadUrl(input: VaultDownloadUrlInput) {
    const itemType = normalizeSalesItemType(input.itemType);
    const itemId = String(input.itemId || "").trim();
    if (!itemType || !itemId) {
        return {
            ok: false as const,
            code: "VAULT_METADATA_INCOMPLETE" as const,
            error: "Vault item is missing type or id.",
        };
    }

    const licenseType = itemType === "beat"
        ? normalizeSalesLicenseType(input.licenseType) || ""
        : "";

    if (itemType === "beat" && !licenseType) {
        return {
            ok: false as const,
            code: "VAULT_LICENSE_REQUIRED" as const,
            error: "Beat vault download requires license type. Refresh purchases from checkout.",
        };
    }

    const downloadUrl = buildSalesDownloadApiUrl({
        itemType,
        itemId,
        licenseType: licenseType || undefined,
    });
    if (!downloadUrl || !isSalesDownloadApiUrl(downloadUrl)) {
        return {
            ok: false as const,
            code: "VAULT_DOWNLOAD_URL_INVALID" as const,
            error: "Could not build a trusted sales download URL.",
        };
    }

    const stored = String(input.storedDownloadUrl || "").trim();
    const legacyCatalogAudio = isLegacyVaultCatalogAudioDownloadUrl(stored);

    return {
        ok: true as const,
        downloadUrl,
        remappedFromLegacy: legacyCatalogAudio && stored !== downloadUrl,
    };
}