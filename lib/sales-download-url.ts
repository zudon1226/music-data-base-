const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: string) {
    return UUID_RE.test(String(value || "").trim());
}

function normalizeItemType(value: unknown): "song" | "album" | "beat" | "" {
    if (value === "album" || value === "beat" || value === "song") return value;
    return "";
}

function normalizeLicenseType(value: unknown): string {
    const licenseType = String(value || "").trim();
    if (licenseType === "Basic" || licenseType === "Premium" || licenseType === "Unlimited" || licenseType === "Exclusive") {
        return licenseType;
    }
    return "";
}

/**
 * Same-origin paid/free sales vault download surface (purchase-bound).
 */
export function buildSalesDownloadApiUrl(input: {
    itemType: string;
    itemId: string;
    licenseType?: string | null;
}) {
    const itemType = normalizeItemType(input.itemType);
    const itemId = String(input.itemId || "").trim();
    if (!itemType || !itemId) return "";
    const params = new URLSearchParams({ itemType, itemId });
    if (itemType === "beat") {
        const licenseType = normalizeLicenseType(input.licenseType) || "";
        if (licenseType) params.set("licenseType", licenseType);
    }
    return `/api/sales/download?${params.toString()}`;
}

export function isSalesDownloadApiUrl(value: string) {
    return String(value || "").trim().startsWith("/api/sales/download?");
}

export function parseSalesDownloadApiUrl(value: string) {
    const apiUrl = String(value || "").trim();
    if (!isSalesDownloadApiUrl(apiUrl)) {
        return { ok: false as const, error: "Not a sales download API URL." };
    }
    try {
        const params = new URL(apiUrl, "https://local.invalid").searchParams;
        const itemType = normalizeItemType(params.get("itemType"));
        const itemId = String(params.get("itemId") || "").trim();
        if (!itemType || !itemId) {
            return { ok: false as const, error: "Invalid sales download parameters." };
        }
        if (itemType !== "album" && !isUuid(itemId)) {
            return { ok: false as const, error: "Invalid sales download parameters." };
        }
        const licenseType = itemType === "beat"
            ? normalizeLicenseType(params.get("licenseType")) || ""
            : "";
        return { ok: true as const, itemType, itemId, licenseType };
    }
    catch {
        return { ok: false as const, error: "Invalid sales download URL." };
    }
}