import { NextResponse } from "next/server";
import { isCatalogItemPubliclyPlayable } from "@/lib/moderation-status.mjs";
import { requireMixtapeOwner } from "@/lib/mixtape-access";
import { mapMixtapeRows, MIXTAPE_COLUMNS, MIXTAPE_TRACK_COLUMNS } from "@/lib/mixtape-data";
import { requireMixtapeRequestUser } from "@/lib/mixtape-route-auth";
import { mixtapeKindFromRow } from "@/lib/mixtape-publish-server";
import {
    MIXTAPE_BUCKET,
    validateMixtapeOwnedContinuousStoragePath,
    validateMixtapeOwnedTrackStoragePath,
} from "@/lib/mixtape-validation";
import { getSupabaseServerClient, isUuid } from "@/lib/server-supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MIXTAPE_PLAYBACK_URL_TTL_SECONDS = 60 * 60;

function jsonResponse(body: Record<string, unknown>, status = 200) {
    return NextResponse.json(body, { status });
}

async function loadPublishedTrack(trackId: string) {
    const supabase = getSupabaseServerClient();
    const trackResult = await supabase
        .from("mixtape_tracks")
        .select(MIXTAPE_TRACK_COLUMNS)
        .eq("id", trackId)
        .maybeSingle();
    if (trackResult.error || !trackResult.data) {
        return { ok: false as const, error: "Mixtape track not found." };
    }
    const trackRow = trackResult.data as unknown as Record<string, unknown>;
    const mixtapeResult = await supabase
        .from("mixtapes")
        .select(MIXTAPE_COLUMNS)
        .eq("id", String(trackRow.mixtape_id))
        .maybeSingle();
    if (mixtapeResult.error || !mixtapeResult.data) {
        return { ok: false as const, error: "Mixtape not found." };
    }
    const mixtapeRow = mixtapeResult.data as unknown as Record<string, unknown>;
    const publicPlayback = trackRow.status === "published"
        && mixtapeRow.status === "published"
        && isCatalogItemPubliclyPlayable(trackRow)
        && isCatalogItemPubliclyPlayable(mixtapeRow);
    return { ok: true as const, trackRow, mixtapeRow, publicPlayback };
}

export async function POST(request: Request) {
    try {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const action = String(body.action || body.mode || "signed-url").trim().toLowerCase();

        const auth = await requireMixtapeRequestUser(request, body, "/api/mixtapes/playback");
        if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);

        if (action === "continuous-signed-url") {
            const mixtapeId = String(body.mixtapeId || body.mixtape_id || "").trim();
            if (!isUuid(mixtapeId)) return jsonResponse({ error: "Invalid mixtape id." }, 400);
            const supabase = getSupabaseServerClient();
            const mixtapeResult = await supabase.from("mixtapes").select(MIXTAPE_COLUMNS).eq("id", mixtapeId).maybeSingle();
            if (mixtapeResult.error || !mixtapeResult.data) return jsonResponse({ error: "Mixtape not found." }, 404);
            const mixtapeRow = mixtapeResult.data as unknown as Record<string, unknown>;
            const kind = mixtapeKindFromRow(mixtapeRow);
            if (kind !== "dj_continuous") return jsonResponse({ error: "Continuous playback applies to DJ mixes only." }, 400);
            const publicPlayback = mixtapeRow.status === "published"
                && isCatalogItemPubliclyPlayable(mixtapeRow)
                && mixtapeRow.copyright_review_status === "cleared";
            if (!publicPlayback) {
                const owner = await requireMixtapeOwner(auth.userId, mixtapeRow.user_id);
                if (!owner.ok) return jsonResponse({ error: "Mixtape not found." }, 404);
            }
            const storagePath = String(mixtapeRow.continuous_storage_path || "").trim();
            if (!storagePath) return jsonResponse({ error: "Continuous mix media is not ready." }, 409);
            const storageOwner = validateMixtapeOwnedContinuousStoragePath(
                storagePath,
                String(mixtapeRow.user_id || ""),
                mixtapeId,
            );
            if (!storageOwner.ok) return jsonResponse({ error: storageOwner.error }, 409);
            const signed = await supabase.storage
                .from(MIXTAPE_BUCKET)
                .createSignedUrl(storageOwner.storagePath, MIXTAPE_PLAYBACK_URL_TTL_SECONDS);
            if (signed.error || !signed.data?.signedUrl) {
                return jsonResponse({ error: "Mixtape playback URL could not be created." }, 500);
            }
            return jsonResponse({
                ok: true,
                signedUrl: signed.data.signedUrl,
                expiresIn: MIXTAPE_PLAYBACK_URL_TTL_SECONDS,
                mixtapeId,
                mode: "continuous",
            });
        }

        if (action !== "signed-url") {
            return jsonResponse({ error: "Unsupported mixtape playback action." }, 400);
        }

        const trackId = String(body.trackId || body.track_id || "").trim();
        if (!isUuid(trackId)) return jsonResponse({ error: "Invalid mixtape track id." }, 400);
        const loaded = await loadPublishedTrack(trackId);
        if (!loaded.ok) return jsonResponse({ error: loaded.error }, 404);

        if (!loaded.publicPlayback) {
            const owner = await requireMixtapeOwner(auth.userId, loaded.trackRow.user_id);
            if (!owner.ok) return jsonResponse({ error: "Mixtape track not found." }, 404);
        }

        const storagePath = String(loaded.trackRow.storage_path || "").trim();
        if (!storagePath) return jsonResponse({ error: "Mixtape track media is not ready." }, 409);
        const storageOwner = validateMixtapeOwnedTrackStoragePath(
            storagePath,
            String(loaded.trackRow.user_id || ""),
            String(loaded.trackRow.mixtape_id || ""),
        );
        if (!storageOwner.ok) {
            return jsonResponse({ error: "Mixtape track media path is invalid." }, 409);
        }
        const supabase = getSupabaseServerClient();
        const signed = await supabase.storage
            .from(MIXTAPE_BUCKET)
            .createSignedUrl(storageOwner.storagePath, MIXTAPE_PLAYBACK_URL_TTL_SECONDS);
        if (signed.error || !signed.data?.signedUrl) {
            return jsonResponse({ error: "Mixtape playback URL could not be created." }, 500);
        }
        const mapped = await mapMixtapeRows({
            mixtapeRows: [loaded.mixtapeRow],
            trackRows: [loaded.trackRow],
        });
        const track = mapped.tracks[0];
        return jsonResponse({
            ok: true,
            signedUrl: signed.data.signedUrl,
            expiresIn: MIXTAPE_PLAYBACK_URL_TTL_SECONDS,
            track: {
                ...track,
                mediaUrl: "",
                storagePath: "",
            },
        });
    }
    catch (error) {
        console.error("[api/mixtapes/playback] POST failed:", error);
        return jsonResponse({ error: "Mixtape playback is unavailable right now." }, 500);
    }
}
