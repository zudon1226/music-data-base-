import { PREVIEW_STAGING_SUPABASE_PROJECT_REF, resolveServerSupabaseProjectSelection } from "./supabase-config";
import { SUPABASE_PROJECT_REF } from "./supabase-config-constants";
import { isPrivateVideosBucketProjectRef } from "./video-private-bucket-policy";

const VIDEOS_BUCKET = "videos";
const VIDEOS_PUBLIC_MARKER = `/storage/v1/object/public/${VIDEOS_BUCKET}/`;

export const VIDEO_PLAYBACK_SIGNED_URL_TTL_SECONDS = 60 * 60;

/** @deprecated Use VIDEO_PLAYBACK_SIGNED_URL_TTL_SECONDS */
export const STAGING_VIDEO_PLAYBACK_SIGNED_URL_TTL_SECONDS = VIDEO_PLAYBACK_SIGNED_URL_TTL_SECONDS;

export function isVideoSignedPlaybackEnabledForProjectRef(projectRef: string) {
    return isPrivateVideosBucketProjectRef(projectRef);
}

export function isVideoSignedPlaybackServerEnabled() {
    try {
        return isVideoSignedPlaybackEnabledForProjectRef(resolveServerSupabaseProjectSelection().projectRef);
    }
    catch {
        return false;
    }
}

/** Staging preview deployments (subset of signed-playback-enabled projects). */
export function isPreviewStagingVideoSignedPlaybackServerEnabled() {
    try {
        const selection = resolveServerSupabaseProjectSelection();
        return selection.mode === "preview-staging"
            && selection.projectRef === PREVIEW_STAGING_SUPABASE_PROJECT_REF
            && isVideoSignedPlaybackEnabledForProjectRef(selection.projectRef);
    }
    catch {
        return false;
    }
}

export function isProductionVideoSignedPlaybackServerEnabled() {
    try {
        const selection = resolveServerSupabaseProjectSelection();
        return selection.mode === "production"
            && selection.projectRef === SUPABASE_PROJECT_REF
            && isVideoSignedPlaybackEnabledForProjectRef(selection.projectRef);
    }
    catch {
        return false;
    }
}

export function normalizeVideoObjectStoragePath(rawPath: string | null | undefined) {
    return decodeURIComponent(String(rawPath || "").trim()).replace(/^\/+/, "").replace(/^videos\/+/i, "");
}

export function resolveVideoObjectStoragePath(
    storagePath: string | null | undefined,
    videoUrl: string | null | undefined,
) {
    const normalized = normalizeVideoObjectStoragePath(storagePath);
    if (normalized.includes("/")) return normalized;

    const cleanUrl = String(videoUrl || "").trim();
    if (!cleanUrl) return normalized;

    try {
        const url = new URL(cleanUrl);
        const markerIndex = url.pathname.indexOf(VIDEOS_PUBLIC_MARKER);
        if (markerIndex >= 0) {
            const path = url.pathname.slice(markerIndex + VIDEOS_PUBLIC_MARKER.length);
            return normalizeVideoObjectStoragePath(decodeURIComponent(path.split("?")[0] || ""));
        }
    }
    catch {
        const markerIndex = cleanUrl.indexOf(VIDEOS_PUBLIC_MARKER);
        if (markerIndex >= 0) {
            const path = cleanUrl.slice(markerIndex + VIDEOS_PUBLIC_MARKER.length).split("?")[0] || "";
            return normalizeVideoObjectStoragePath(decodeURIComponent(path));
        }
    }
    return normalized;
}
