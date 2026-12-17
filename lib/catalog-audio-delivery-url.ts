/**
 * Same-origin catalog audio delivery URLs (private `songs` bucket on locked Supabase refs).
 * Never synthesizes `/storage/v1/object/public/songs/` when private delivery is required.
 */

import {
    isPermanentPublicSongStorageUrl,
    normalizeSongStoragePath,
    resolveSongStoragePath,
} from "./song-storage-path";
import { isPrivateSongsBucketPlaybackRequired } from "./song-private-bucket-policy";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: string) {
    return UUID_RE.test(String(value || "").trim());
}

export function resolveTrustedSongStoragePath(
    storagePath: string | null | undefined,
    audioUrl: string | null | undefined,
) {
    return resolveSongStoragePath(storagePath, audioUrl);
}

export type CatalogAudioDeliveryInput = {
    songId?: string | null;
    storagePath?: string | null;
    audioUrl?: string | null;
    projectRef?: string;
};

/**
 * Playback/download surface for catalog songs and beats (beat uses underlying song id + path).
 */
export function buildCatalogAudioApiDeliveryUrl(input: CatalogAudioDeliveryInput): string {
    const storagePath = resolveTrustedSongStoragePath(input.storagePath, input.audioUrl);
    const songId = String(input.songId || "").trim();
    const audioUrl = String(input.audioUrl || "").trim();
    const privateRequired = isPrivateSongsBucketPlaybackRequired(input.projectRef);

    if (privateRequired) {
        if (audioUrl && isPermanentPublicSongStorageUrl(audioUrl)) {
            // Legacy public URL ignored — delivery via API + storage_path only.
        }
        if (!storagePath) {
            return "";
        }
        const params = new URLSearchParams({ path: storagePath });
        if (songId && isUuid(songId)) {
            params.set("songId", songId);
        }
        return `/api/audio?${params.toString()}`;
    }

    if (audioUrl.startsWith("/api/audio?")) {
        return audioUrl;
    }
    if (audioUrl && /^https?:\/\//i.test(audioUrl)) {
        return audioUrl;
    }
    if (storagePath) {
        const params = new URLSearchParams({ path: storagePath });
        if (songId && isUuid(songId)) {
            params.set("songId", songId);
        }
        return `/api/audio?${params.toString()}`;
    }
    return audioUrl || "";
}

export function buildBeatCatalogAudioDeliveryUrl(
    beat: {
        song_id?: string | null;
        songId?: string | null;
        storage_path?: string | null;
        storagePath?: string | null;
        audio_url?: string | null;
        audioUrl?: string | null;
    },
    projectRef?: string,
) {
    const songId = String(beat.song_id || beat.songId || "").trim();
    return buildCatalogAudioApiDeliveryUrl({
        songId,
        storagePath: beat.storage_path || beat.storagePath,
        audioUrl: beat.audio_url || beat.audioUrl,
        projectRef,
    });
}

export function isCatalogAudioApiDeliveryUrl(value: string) {
    return String(value || "").trim().startsWith("/api/audio?");
}

/**
 * Validate client-supplied storage path against authoritative song row (folder-style paths).
 */
export function validateClientStoragePathAgainstSong(
    clientStoragePath: string | null | undefined,
    songStoragePath: string | null | undefined,
    songAudioUrl: string | null | undefined,
) {
    const trusted = normalizeSongStoragePath(
        resolveTrustedSongStoragePath(songStoragePath, songAudioUrl),
    );
    const client = normalizeSongStoragePath(clientStoragePath);
    if (!trusted) {
        return { ok: false as const, error: "Song storage path is not available for this beat." };
    }
    if (client && client !== trusted) {
        return { ok: false as const, error: "Beat storage metadata does not match the uploaded song record." };
    }
    return { ok: true as const, storagePath: trusted };
}