import { NextResponse } from "next/server";
import { requireMixtapeOwner } from "@/lib/mixtape-access";
import { mapMixtapeRows, MIXTAPE_COLUMNS, MIXTAPE_TRACK_COLUMNS } from "@/lib/mixtape-data";
import { mapMixtapeRow } from "@/lib/mixtape-types";
import { requireMixtapeRequestCreator, requireMixtapeRequestUser } from "@/lib/mixtape-route-auth";
import { assertMixtapePublishAllowed } from "@/lib/mixtape-publish-server";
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

export async function PATCH(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    try {
        const { id } = await context.params;
        if (!isUuid(id)) return jsonResponse({ error: "Invalid mixtape id." }, 400);
        const body = await request.json().catch(() => ({})) as Record<string, unknown>;
        const auth = await requireMixtapeRequestCreator(request, body, `/api/mixtapes/${id}`, {
            requireUploadUnlocked: true,
        });
        if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);

        const mixtapeResult = await loadMixtape(id);
        if (mixtapeResult.error) return jsonResponse({ error: getErrorMessage(mixtapeResult.error) }, 500);
        if (!mixtapeResult.data) return jsonResponse({ error: "Mixtape not found." }, 404);
        const existing = mixtapeResult.data as unknown as Record<string, unknown>;
        const owner = await requireMixtapeOwner(auth.userId, existing.user_id);
        if (!owner.ok) return jsonResponse({ error: owner.error }, owner.status);

        const updates: Record<string, unknown> = {};
        if (body.title != null) updates.title = String(body.title).trim().slice(0, 160);
        if (body.description != null) updates.description = String(body.description).slice(0, 8000);
        if (body.genre != null) updates.genre = String(body.genre).slice(0, 100);
        if (body.explicitContent != null) updates.explicit_content = Boolean(body.explicitContent);
        if (body.djDisplayName != null) updates.dj_display_name = String(body.djDisplayName).slice(0, 200);
        if (body.selectorDisplayName != null) updates.selector_display_name = String(body.selectorDisplayName).slice(0, 200);
        if (body.soundSystemName != null) updates.sound_system_name = String(body.soundSystemName).slice(0, 200);
        if (body.eventName != null) updates.event_name = String(body.eventName).slice(0, 200);
        if (body.recordedAt != null) updates.recorded_at = body.recordedAt;

        const nextStatus = body.status != null ? String(body.status) : String(existing.status || "draft");
        if (nextStatus === "published") {
            const publishCheck = assertMixtapePublishAllowed({
                ...existing,
                ...updates,
                status: "published",
            });
            if (!publishCheck.ok) {
                return jsonResponse({ error: publishCheck.error, code: publishCheck.code }, publishCheck.status);
            }
            updates.status = "published";
            updates.published_at = new Date().toISOString();
        }
        else if (body.status != null) {
            updates.status = nextStatus;
        }

        if (Object.keys(updates).length === 0) {
            return jsonResponse({ error: "No supported mixtape updates were provided." }, 400);
        }

        const supabase = getSupabaseServerClient();
        const result = await supabase.from("mixtapes").update(updates).eq("id", id).select(MIXTAPE_COLUMNS).single();
        if (result.error || !result.data) {
            return jsonResponse({ error: getErrorMessage(result.error) || "Could not update mixtape." }, 500);
        }
        return jsonResponse({ mixtape: mapMixtapeRow(result.data as unknown as Record<string, unknown>) });
    }
    catch (error) {
        console.error("[api/mixtapes/:id] PATCH failed:", error);
        return jsonResponse({ error: getErrorMessage(error) }, 500);
    }
}
