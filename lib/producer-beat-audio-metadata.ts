/**
 * Trusted producer-beat audio fields derived from the linked `songs` row (not client URLs).
 */

import { validateClientStoragePathAgainstSong } from "./catalog-audio-delivery-url";
import {
    isPrivateSongsBucketPlaybackRequired,
    persistedAudioUrlForPrivateBucket,
    resolvePersistedAudioUrlForUpload,
} from "./song-private-bucket-policy";

export type BeatSongTrustRow = {
    id: string;
    user_id: string | null;
    storage_path: string | null;
    audio_url: string | null;
};

export function resolveTrustedProducerBeatAudioFields(
    songRow: BeatSongTrustRow,
    clientInput: { storagePath?: string | null; audioUrl?: string | null },
) {
    const pathCheck = validateClientStoragePathAgainstSong(
        clientInput.storagePath,
        songRow.storage_path,
        songRow.audio_url,
    );
    if (!pathCheck.ok) {
        return pathCheck;
    }

    const storage_path = pathCheck.storagePath;
    const serverSongAudio = String(songRow.audio_url || "").trim();
    const audio_url = isPrivateSongsBucketPlaybackRequired()
        ? persistedAudioUrlForPrivateBucket()
        : resolvePersistedAudioUrlForUpload(storage_path, serverSongAudio);

    return {
        ok: true as const,
        storage_path,
        audio_url,
        song_id: songRow.id,
    };
}