/**
 * Private `videos` bucket playback and persistence for locked Supabase project refs
 * (staging preview ref + Production ref). Signed playback and empty `video_url` persistence
 * when `isPrivateVideosBucketPlaybackRequired()` is true for the configured project.
 */

import { PREVIEW_STAGING_SUPABASE_PROJECT_REF } from "./supabase-config";
import { SUPABASE_PROJECT_REF } from "./supabase-config-constants";

/** Projects where the private `videos` bucket uses signed playback and empty persisted URLs. */
export const PRIVATE_VIDEOS_BUCKET_PROJECT_REFS = [
    PREVIEW_STAGING_SUPABASE_PROJECT_REF,
    SUPABASE_PROJECT_REF,
] as const;

export const PRIVATE_VIDEOS_BUCKET_PROJECT_REF = PREVIEW_STAGING_SUPABASE_PROJECT_REF;

export function extractSupabaseProjectRefFromUrl(url: string) {
    const trimmed = String(url || "").trim();
    const match = trimmed.match(/https?:\/\/([a-z0-9]+)\.supabase\.co/i);
    return match?.[1] || "";
}

export function readConfiguredSupabaseProjectRef() {
    const fromUrl = extractSupabaseProjectRefFromUrl(process.env.NEXT_PUBLIC_SUPABASE_URL || "");
    if (fromUrl) {
        return fromUrl;
    }
    const fromKey = extractSupabaseProjectRefFromUrl(
        process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "",
    );
    return fromKey;
}

/** Staging videos bucket is private; catalog playback must use authorized signed URLs. */
export function isPrivateVideosBucketProjectRef(projectRef: string) {
    return (PRIVATE_VIDEOS_BUCKET_PROJECT_REFS as readonly string[]).includes(projectRef);
}

export function isPrivateVideosBucketPlaybackRequired(projectRef = readConfiguredSupabaseProjectRef()) {
    return isPrivateVideosBucketProjectRef(projectRef);
}

/**
 * Value stored in `videos.video_url` for new rows when the bucket is private.
 * Empty keeps storage_path as the durable object reference without a public Storage URL.
 */
export function persistedVideoUrlForPrivateBucket() {
    return "";
}

export function resolvePersistedVideoUrlForUpload(storagePath: string) {
    if (!storagePath.trim()) {
        return "";
    }
    if (isPrivateVideosBucketPlaybackRequired()) {
        return persistedVideoUrlForPrivateBucket();
    }
    return "";
}

/** Whether canonical playback resolution may synthesize `/object/public/videos/` from storage_path alone. */
export function maySynthesizePublicPlaybackUrlFromStoragePath(projectRef = readConfiguredSupabaseProjectRef()) {
    return !isPrivateVideosBucketPlaybackRequired(projectRef);
}

export function isPermanentPublicVideoStorageUrl(value: string) {
    const clean = String(value || "").trim();
    if (!clean) {
        return false;
    }
    try {
        const url = new URL(clean);
        return url.hostname.endsWith(".supabase.co")
            && url.pathname.includes("/storage/v1/object/public/videos/");
    }
    catch {
        return clean.includes("/storage/v1/object/public/videos/");
    }
}