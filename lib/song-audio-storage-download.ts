/**
 * Service-role songs bucket byte resolution for catalog playback and sales downloads.
 */

import { resolveCatalogSongForAudio } from "@/lib/audio-playback-guard";
import { isPrivateSongsBucketPlaybackRequired } from "@/lib/song-private-bucket-policy";
import {
    encodeSongStoragePath,
    extractSongStoragePathFromPublicUrl,
    isLegacySongFilenamePath,
    normalizeSongStoragePath,
    SONGS_BUCKET,
} from "@/lib/song-storage-path";
import { getErrorMessage, getSupabaseServerClient } from "@/lib/server-supabase";
import { readSupabaseProjectUrl } from "@/lib/supabase-config";

export function getSongAudioContentType(path: string) {
    const extension = path.split(".").pop()?.toLowerCase();
    if (extension === "wav") return "audio/wav";
    if (extension === "m4a") return "audio/mp4";
    if (extension === "aac") return "audio/aac";
    return "audio/mpeg";
}

async function downloadFromStorage(path: string) {
    const supabase = getSupabaseServerClient();
    const normalizedPath = normalizeSongStoragePath(path);
    const { data, error } = await supabase.storage.from(SONGS_BUCKET).download(normalizedPath);
    return { normalizedPath, data, error };
}

export type SongAudioDownloadResult =
    | { storagePath: string; data: Blob; contentType: string }
    | { error: string; storagePath?: string; status?: number; code?: string };

export async function resolveSongAudioStorageDownload(storagePath: string): Promise<SongAudioDownloadResult> {
    const normalized = normalizeSongStoragePath(storagePath);
    if (!normalized) {
        return { error: "Missing audio path.", status: 400, code: "MISSING_PATH" };
    }

    const candidates = [normalized];
    const fromPublicUrl = extractSongStoragePathFromPublicUrl(normalized);
    if (fromPublicUrl && !candidates.includes(fromPublicUrl)) {
        candidates.push(fromPublicUrl);
    }

    if (isLegacySongFilenamePath(normalized)) {
        const supabase = getSupabaseServerClient();
        const catalog = await resolveCatalogSongForAudio(supabase, { rawPath: normalized });
        if (catalog.storagePath && !candidates.includes(catalog.storagePath)) {
            candidates.unshift(catalog.storagePath);
        }
    }

    let lastError = "Audio file could not be loaded.";
    for (const candidate of candidates) {
        const download = await downloadFromStorage(candidate);
        if (!download.error && download.data) {
            return {
                storagePath: download.normalizedPath,
                data: download.data,
                contentType: download.data.type || getSongAudioContentType(download.normalizedPath),
            };
        }
        lastError = download.error ? getErrorMessage(download.error) : lastError;

        if (!isPrivateSongsBucketPlaybackRequired()) {
            const publicUrl = `${readSupabaseProjectUrl()}/storage/v1/object/public/${SONGS_BUCKET}/${encodeSongStoragePath(candidate)}`;
            const response = await fetch(publicUrl, { cache: "no-store" });
            if (response.ok) {
                const data = await response.blob();
                return {
                    storagePath: candidate,
                    data,
                    contentType: response.headers.get("content-type") || getSongAudioContentType(candidate),
                };
            }
            lastError = `Public audio URL fetch failed with HTTP ${response.status}.`;
        }
    }

    return { error: lastError, storagePath: normalized, status: 500, code: "AUDIO_FETCH_FAILED" };
}