/**
 * Server-side storage path validation for creator upload prepare/save-metadata.
 */
export function normalizeUploadStoragePath(raw: string) {
    return String(raw || "").trim().replace(/^\/+/, "");
}

export type UserStoragePathResult =
    | { ok: true; storagePath: string }
    | { ok: false; error: string };

export function validateUserOwnedStoragePath(
    storagePath: string,
    authUserId: string,
): UserStoragePathResult {
    const normalizedPath = normalizeUploadStoragePath(storagePath);
    if (!normalizedPath) {
        return { ok: false, error: "storagePath is required." };
    }
    if (!authUserId) {
        return { ok: false, error: "Missing authenticated user id." };
    }
    if (normalizedPath.includes("..") || normalizedPath.includes("\\")) {
        return { ok: false, error: "storagePath contains invalid path segments." };
    }
    const segments = normalizedPath.split("/").filter(Boolean);
    if (segments.length < 2) {
        return { ok: false, error: "storagePath must include a user folder and object name." };
    }
    const storageFolder = segments[0] || "";
    if (storageFolder !== authUserId) {
        return {
            ok: false,
            error: `storagePath folder ${storageFolder || "(missing)"} must match session userId ${authUserId}.`,
        };
    }
    return { ok: true, storagePath: normalizedPath };
}