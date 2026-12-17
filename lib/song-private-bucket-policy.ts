/**
 * Private `songs` bucket delivery for locked Supabase project refs
 * (staging preview ref + Production ref). Prefer `storage_path` + `/api/audio`
 * instead of persisting `/object/public/songs/` URLs.
 */

import { PREVIEW_STAGING_SUPABASE_PROJECT_REF } from "./supabase-config";
import { SUPABASE_PROJECT_REF } from "./supabase-config-constants";
import { readConfiguredSupabaseProjectRef } from "./video-private-bucket-policy";

/** Projects where the `songs` bucket is or will be private (authorized delivery only). */
export const PRIVATE_SONGS_BUCKET_PROJECT_REFS = [
    PREVIEW_STAGING_SUPABASE_PROJECT_REF,
    SUPABASE_PROJECT_REF,
] as const;

export function isPrivateSongsBucketProjectRef(projectRef: string) {
    return (PRIVATE_SONGS_BUCKET_PROJECT_REFS as readonly string[]).includes(projectRef);
}

export function isPrivateSongsBucketPlaybackRequired(projectRef = readConfiguredSupabaseProjectRef()) {
    return isPrivateSongsBucketProjectRef(projectRef);
}

/** Value stored in `songs.audio_url` for new rows when the bucket is private. */
export function persistedAudioUrlForPrivateBucket() {
    return "";
}

/**
 * Audio URL persisted on insert. Empty when private; otherwise prefer client-supplied public URL.
 */
export function resolvePersistedAudioUrlForUpload(
    storagePath: string,
    clientPublicUrl = "",
) {
    if (!storagePath.trim()) {
        return "";
    }
    if (isPrivateSongsBucketPlaybackRequired()) {
        return persistedAudioUrlForPrivateBucket();
    }
    return String(clientPublicUrl || "").trim();
}