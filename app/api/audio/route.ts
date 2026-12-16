import {
    AudioPlaybackGuardError,
    evaluateSongAudioPlaybackAccess,
    resolveAudioPlaybackViewer,
    resolveCatalogSongForAudio,
} from "@/lib/audio-playback-guard";
import {
    getSongAudioContentType,
    resolveSongAudioStorageDownload,
} from "@/lib/song-audio-storage-download";
import { normalizeSongStoragePath } from "@/lib/song-storage-path";
import { getSupabaseServerClient } from "@/lib/server-supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        const path = searchParams.get("path") || "";
        const songId = String(searchParams.get("songId") || "").trim();
        const supabase = getSupabaseServerClient();
        const viewer = await resolveAudioPlaybackViewer(request);
        const catalog = await resolveCatalogSongForAudio(supabase, { songId, rawPath: path });
        const access = evaluateSongAudioPlaybackAccess(catalog.song, viewer);

        if (!access.ok) {
            return Response.json({ error: access.error, code: access.code }, { status: 404 });
        }

        const storagePath = catalog.storagePath || normalizeSongStoragePath(path);
        if (!storagePath) {
            return Response.json({ error: songId ? "Missing audio path for song." : "Missing audio path.", code: "MISSING_PATH" }, { status: 400 });
        }

        const resolved = await resolveSongAudioStorageDownload(storagePath);

        if ("error" in resolved) {
            console.error("[api/audio] Supabase download failed:", {
                path,
                songId: songId || null,
                storagePath: resolved.storagePath || path,
                error: resolved.error,
            });
            return Response.json(
                { error: resolved.error || "Audio file could not be loaded.", code: resolved.code || "AUDIO_FETCH_FAILED" },
                { status: resolved.status || 500 },
            );
        }

        return new Response(resolved.data.stream(), {
            headers: {
                "Content-Type": resolved.contentType || getSongAudioContentType(resolved.storagePath || path),
                "Cache-Control": "public, max-age=3600",
            },
        });
    }
    catch (error) {
        if (error instanceof AudioPlaybackGuardError) {
            console.error("[api/audio] moderation guard blocked delivery:", error.message);
            return Response.json({ error: error.message, code: error.code }, { status: 503 });
        }
        console.error("[api/audio] Server error:", error);
        return Response.json({ error: error instanceof Error ? error.message : "Audio file could not be loaded." }, { status: 500 });
    }
}