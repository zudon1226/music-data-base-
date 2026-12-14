import { NextResponse } from "next/server";
import { resolveAudioPlaybackViewer } from "@/lib/audio-playback-guard";
import { evaluateVideoSignedPlaybackAccess } from "@/lib/video-playback-access";
import { getErrorMessage, getSupabaseServerClient, isUuid } from "@/lib/server-supabase";
import {
    isVideoSignedPlaybackServerEnabled,
    resolveVideoObjectStoragePath,
    VIDEO_PLAYBACK_SIGNED_URL_TTL_SECONDS,
} from "@/lib/video-playback-staging-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VIDEOS_BUCKET = "videos";

function json(body: Record<string, unknown>, status = 200) {
    return NextResponse.json(body, { status });
}

type Params = { params: Promise<{ id: string }> };

/**
 * Signed playback URLs for catalog videos in the private `videos` bucket (locked staging + Production refs).
 */
export async function POST(request: Request, context: Params) {
    try {
        if (!isVideoSignedPlaybackServerEnabled()) {
            return json({ error: "Video signed playback is not enabled for this deployment." }, 404);
        }

        const { id: videoId } = await context.params;
        if (!isUuid(videoId)) {
            return json({ error: "Invalid video id.", code: "INVALID_ID" }, 400);
        }

        const viewer = await resolveAudioPlaybackViewer(request);
        const supabase = getSupabaseServerClient();
        const videoResult = await supabase
            .from("videos")
            .select("id,title,user_id,storage_path,video_url,moderation_state")
            .eq("id", videoId)
            .maybeSingle();

        if (videoResult.error) {
            return json({ error: getErrorMessage(videoResult.error) }, 500);
        }
        if (!videoResult.data) {
            return json({ error: "Video not found.", code: "NOT_FOUND" }, 404);
        }

        const video = videoResult.data as Record<string, unknown>;
        const access = evaluateVideoSignedPlaybackAccess(
            {
                id: String(video.id || ""),
                user_id: video.user_id as string | null,
                moderation_state: video.moderation_state as string | null,
            },
            viewer,
        );
        if (!access.ok) {
            return json({ error: access.error, code: access.code }, 404);
        }

        const objectPath = resolveVideoObjectStoragePath(
            video.storage_path as string,
            video.video_url as string,
        );
        if (!objectPath) {
            return json({ error: "Video media path is missing.", code: "MISSING_PATH" }, 409);
        }

        const signed = await supabase.storage
            .from(VIDEOS_BUCKET)
            .createSignedUrl(objectPath, VIDEO_PLAYBACK_SIGNED_URL_TTL_SECONDS);

        if (signed.error || !signed.data?.signedUrl) {
            return json({ error: "Video playback URL could not be created." }, 500);
        }

        return json({
            ok: true,
            videoId,
            expiresIn: VIDEO_PLAYBACK_SIGNED_URL_TTL_SECONDS,
            signedUrl: signed.data.signedUrl,
            accessMode: access.accessMode,
        });
    }
    catch (error) {
        console.error("[api/videos/[id]/playback] POST failed:", error);
        return json({ error: getErrorMessage(error) }, 500);
    }
}