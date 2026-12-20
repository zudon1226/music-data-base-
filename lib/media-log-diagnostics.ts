/**
 * Log-safe media diagnostics. Nothing produced here may contain storage paths, media URLs
 * (public or signed) or tokens — only IDs, booleans, reasons and field names.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const LOG_GATE_DEFAULT_MAX_KEYS = 500;

/** Returns true the first time each key is seen; afterwards (and once `maxKeys` distinct keys are seen) false. */
export function createOncePerKeyGate(maxKeys = LOG_GATE_DEFAULT_MAX_KEYS) {
    const seen = new Set<string>();
    return (key: string) => {
        const normalized = String(key || "").trim();
        if (!normalized || seen.has(normalized) || seen.size >= maxKeys) {
            return false;
        }
        seen.add(normalized);
        return true;
    };
}

export type MissingVideoUrlReason = "deferred-signed-playback" | "missing-url";

/**
 * A catalog video with no URL is expected when the videos bucket is private: it has a storage
 * object and plays through the deferred signed-URL request. Only the other case is a real defect.
 */
export function classifyMissingVideoUrl(input: { id: string; storagePath: string | null | undefined; signedPlaybackEnabled: boolean }): MissingVideoUrlReason {
    const id = String(input.id || "").trim();
    const storagePath = String(input.storagePath || "").trim();
    return input.signedPlaybackEnabled && UUID_PATTERN.test(id) && storagePath ? "deferred-signed-playback" : "missing-url";
}

/** Names of the given fields that hold a non-empty string, never their values. */
export function presentFieldNames(record: Record<string, unknown> | null | undefined, keys?: string[]) {
    if (!record) return [] as string[];
    return (keys ?? Object.keys(record)).filter((key) => typeof record[key] === "string" && String(record[key]).trim().length > 0);
}

export function missingVideoUrlLogDetails(input: { id: string; storagePath: string | null | undefined; reason: MissingVideoUrlReason }) {
    return {
        id: String(input.id || "").trim(),
        reason: input.reason,
        hasStoragePath: String(input.storagePath || "").trim().length > 0,
    };
}
