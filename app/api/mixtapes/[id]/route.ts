import { NextResponse } from "next/server";
import { requireMixtapeOwner } from "@/lib/mixtape-access";
import { mapMixtapeRows, MIXTAPE_COLUMNS, MIXTAPE_TRACK_COLUMNS } from "@/lib/mixtape-data";
import { requireMixtapeRequestUser } from "@/lib/mixtape-route-auth";
import { getErrorMessage, getSupabaseServerClient, isUuid } from "@/lib/server-supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonResponse(body: Record<string, unknown>, status = 200) {
    return NextResponse.json(body, { status });
}

async function loadMixtape(mixtapeId: string) {
    return getSupabaseServerClient()
        .from("mixtapes")
        .select(MIXTAPE_COLUMNS)
        .eq("id", mixtapeId)
        .maybeSingle();
}

export async function GET(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    try {
        const { id } = await context.params;
        if (!isUuid(id)) return jsonResponse({ error: "Invalid mixtape id." }, 400);
        const mixtapeResult = await loadMixtape(id);
        if (mixtapeResult.error) return jsonResponse({ error: getErrorMessage(mixtapeResult.error) }, 500);
        if (!mixtapeResult.data) return jsonResponse({ error: "Mixtape not found." }, 404);
        const mixtapeRow = mixtapeResult.data as unknown as Record<string, unknown>;
        const isPublic = mixtapeRow.status === "published" && mixtapeRow.moderation_state === "clear";
        let canManage = false;
        if (!isPublic || new URL(request.url).searchParams.get("scope") === "mine") {
            const userId = new URL(request.url).searchParams.get("userId")?.trim() || "";
            const auth = await requireMixtapeRequestUser(request, { userId }, `/api/mixtapes/${id}`);
            if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);
            canManage = await requireMixtapeOwner(auth.userId, mixtapeRow.user_id).then((result) => result.ok);
            if (!isPublic && !canManage) return jsonResponse({ error: "Mixtape not found." }, 404);
        }
        const supabase = getSupabaseServerClient();
        let trackQuery = supabase
            .from("mixtape_tracks")
            .select(MIXTAPE_TRACK_COLUMNS)
            .eq("mixtape_id", id)
            .order("position", { ascending: true });
        if (!canManage) trackQuery = trackQuery.eq("status", "published").eq("moderation_state", "clear");
        const trackResult = await trackQuery;
        if (trackResult.error) return jsonResponse({ error: getErrorMessage(trackResult.error) }, 500);
        const mapped = await mapMixtapeRows({
            mixtapeRows: [mixtapeRow],
            trackRows: (trackResult.data || []) as unknown as Record<string, unknown>[],
            publishedOnly: !canManage,
        });
        return jsonResponse({
            mixtape: canManage
                ? mapped.mixtapes[0]
                : { ...mapped.mixtapes[0], coverStoragePath: "" },
            tracks: canManage
                ? mapped.tracks
                : mapped.tracks.map((track) => ({
                    ...track,
                    mediaUrl: "",
                    storagePath: "",
                })),
            canManage,
        });
    }
    catch (error) {
        console.error("[api/mixtapes/:id] GET failed:", error);
        return jsonResponse({ error: getErrorMessage(error) }, 500);
    }
}
