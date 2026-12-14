import { isCatalogItemPubliclyPlayable } from "@/lib/moderation-status.mjs";
import type { AudioPlaybackViewer } from "@/lib/audio-playback-guard";

export type VideoPlaybackRow = {
    id: string;
    user_id?: string | null;
    moderation_state?: string | null;
};

const NOT_FOUND = {
    ok: false as const,
    code: "NOT_FOUND" as const,
    error: "Video not found.",
};

/**
 * Staging signed-playback visibility (aligned with /api/videos/[id]/download metadata checks).
 *
 * Authentication policy for signing:
 * - Public catalog (moderation clear): no Bearer required — the HTML video element cannot attach Authorization;
 *   capability is the short-lived signed URL (same pattern as public podcast episodes).
 * - Non-public rows: owner or platform admin must present a matching Bearer (allowOwner / isAdmin paths).
 */
export function evaluateVideoSignedPlaybackAccess(
    video: VideoPlaybackRow | null | undefined,
    viewer: AudioPlaybackViewer,
) {
    if (!video) {
        return NOT_FOUND;
    }
    const isPublicCatalog = isCatalogItemPubliclyPlayable(video as Record<string, unknown>, {
        allowOwner: false,
        viewerUserId: "",
        isAdmin: false,
    });
    if (isPublicCatalog) {
        return { ok: true as const, video, accessMode: "public_catalog" as const };
    }
    if (!viewer.userId) {
        return NOT_FOUND;
    }
    if (
        isCatalogItemPubliclyPlayable(video as Record<string, unknown>, {
            allowOwner: true,
            viewerUserId: viewer.userId,
            isAdmin: viewer.isAdmin,
        })
    ) {
        return { ok: true as const, video, accessMode: "owner_or_admin" as const };
    }
    return NOT_FOUND;
}