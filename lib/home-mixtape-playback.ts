/**
 * Home Mixtape details and playback. Details come from `GET /api/mixtapes/:id`, which only
 * returns published, moderation-clear tracks with storage paths removed. Audio stays in the
 * private `mixtapes` bucket; `POST /api/mixtapes/playback` validates the session and returns a
 * short-lived signed URL that is handed straight to the global player. Every returned song
 * carries `mixtapeId`, which makes the player skip Recently Played persistence.
 */

import { mixtapeTrackToPlaybackSong, type MixtapePlaybackSong } from "@/lib/mixtape-playback-client";
import { mapMixtapeRow, mapMixtapeTrackRow, type Mixtape, type MixtapeTrack } from "@/lib/mixtape-types";

export const HOME_MIXTAPE_DETAIL_ERROR = "This mixtape could not be opened right now. Please try again later.";
export const HOME_MIXTAPE_DETAIL_EMPTY = "This mixtape has no published tracks yet.";
export const HOME_MIXTAPE_PLAYBACK_ERROR = "This track could not be played right now. Please try again later.";
export const HOME_MIXTAPE_SIGN_IN_REQUIRED = "Sign in again to play mixtapes.";

export type HomeMixtapeFetcher = (
    path: string,
    init?: RequestInit & { requireAuth?: boolean },
) => Promise<Response>;

export type HomeMixtapeDetail = {
    mixtape: Mixtape | null;
    tracks: MixtapeTrack[];
    error: string;
};

async function readJson(response: Response) {
    return (await response.json().catch(() => ({}))) as Record<string, unknown>;
}

function asRecord(value: unknown) {
    return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/** API responses are camelCase; map them back through the shared row mappers. */
function toMixtape(value: unknown): Mixtape | null {
    const row = asRecord(value);
    if (!row.id) return null;
    return {
        ...mapMixtapeRow({
            id: row.id,
            user_id: row.userId,
            title: row.title,
            description: row.description,
            category_id: row.categoryId,
            category_slug: row.categorySlug,
            category_label: row.categoryLabel,
            genre: row.genre,
            explicit_content: row.explicitContent,
            cover_image_url: row.coverImageUrl,
            status: row.status,
            moderation_state: row.moderationState,
            is_featured: row.isFeatured,
            release_date: row.releaseDate,
            published_at: row.publishedAt,
            play_count: row.playCount,
            favorite_count: row.favoriteCount,
            created_at: row.createdAt,
            updated_at: row.updatedAt,
            creator_name: row.creatorName,
        }),
        coverStoragePath: "",
        trackCount: Number(row.trackCount) || 0,
    };
}

function toTrack(value: unknown, mixtape: Mixtape | null): MixtapeTrack {
    const row = asRecord(value);
    return {
        ...mapMixtapeTrackRow({
            id: row.id,
            mixtape_id: row.mixtapeId,
            user_id: row.userId,
            position: row.position,
            title: row.title,
            description: row.description,
            file_name: row.fileName,
            mime_type: row.mimeType,
            duration_seconds: row.durationSeconds,
            status: row.status,
            moderation_state: row.moderationState,
            play_count: row.playCount,
            published_at: row.publishedAt,
            created_at: row.createdAt,
            updated_at: row.updatedAt,
        }, mixtape || undefined),
        storagePath: "",
        mediaUrl: "",
    };
}

/** Listeners only ever see published, moderation-clear tracks, in position order. */
export function listenableMixtapeTracks(tracks: ReadonlyArray<MixtapeTrack>) {
    return tracks
        .filter((track) => track.id && track.status === "published" && track.moderationState === "clear")
        .sort((a, b) => a.position - b.position);
}

export async function loadHomeMixtapeDetail(
    fetcher: HomeMixtapeFetcher,
    mixtapeId: string,
): Promise<HomeMixtapeDetail> {
    try {
        const response = await fetcher(`/api/mixtapes/${encodeURIComponent(mixtapeId)}`, {
            requireAuth: false,
            method: "GET",
            cache: "no-store",
        });
        if (!response.ok) return { mixtape: null, tracks: [], error: HOME_MIXTAPE_DETAIL_ERROR };
        const data = await readJson(response);
        const mixtape = toMixtape(data.mixtape);
        if (!mixtape) return { mixtape: null, tracks: [], error: HOME_MIXTAPE_DETAIL_ERROR };
        const tracks = Array.isArray(data.tracks) ? data.tracks.map((track) => toTrack(track, mixtape)) : [];
        return { mixtape, tracks: listenableMixtapeTracks(tracks), error: "" };
    }
    catch {
        return { mixtape: null, tracks: [], error: HOME_MIXTAPE_DETAIL_ERROR };
    }
}

export type HomeMixtapePlaybackResult =
    | { ok: true; song: MixtapePlaybackSong }
    | { ok: false; error: string };

export async function requestHomeMixtapeTrackPlayback(
    fetcher: HomeMixtapeFetcher,
    input: { userId: string; track: MixtapeTrack },
): Promise<HomeMixtapePlaybackResult> {
    const userId = String(input.userId || "").trim();
    if (!userId) return { ok: false, error: HOME_MIXTAPE_SIGN_IN_REQUIRED };
    if (!input.track.id || !input.track.mixtapeId) return { ok: false, error: HOME_MIXTAPE_PLAYBACK_ERROR };
    try {
        const response = await fetcher("/api/mixtapes/playback", {
            requireAuth: true,
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ userId, trackId: input.track.id, action: "signed-url" }),
        });
        if (response.status === 401 || response.status === 403) {
            return { ok: false, error: HOME_MIXTAPE_SIGN_IN_REQUIRED };
        }
        if (!response.ok) return { ok: false, error: HOME_MIXTAPE_PLAYBACK_ERROR };
        const data = await readJson(response);
        const signedUrl = String(data.signedUrl || "").trim();
        if (!/^https:\/\//i.test(signedUrl)) return { ok: false, error: HOME_MIXTAPE_PLAYBACK_ERROR };
        const song = mixtapeTrackToPlaybackSong({ ...input.track, storagePath: "", mediaUrl: "" }, signedUrl);
        return { ok: true, song: { ...song, audioPath: undefined } };
    }
    catch {
        return { ok: false, error: HOME_MIXTAPE_PLAYBACK_ERROR };
    }
}
