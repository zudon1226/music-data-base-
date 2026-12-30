import { NextResponse } from "next/server";
import { requireMixtapeOwner } from "@/lib/mixtape-access";
import { requireMixtapeRequestCreator, requireMixtapeRequestUser } from "@/lib/mixtape-route-auth";
import { getErrorMessage, getSupabaseServerClient, isUuid } from "@/lib/server-supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: Record<string, unknown>, status = 200) {
    return NextResponse.json(body, { status });
}

function mapSegmentRow(row: Record<string, unknown>) {
    return {
        id: String(row.id || ""),
        position: Number(row.position) || 0,
        startMs: Number(row.start_ms) || 0,
        endMs: row.end_ms == null ? null : Number(row.end_ms),
        segmentTitle: String(row.segment_title || ""),
        featuredArtistName: String(row.featured_artist_name || ""),
        isrc: String(row.isrc || ""),
        recordingRightsHolderRef: String(row.recording_rights_holder_ref || ""),
        compositionRightsHolderRef: String(row.composition_rights_holder_ref || ""),
        claimStatus: String(row.claim_status || "unreviewed"),
    };
}

export async function GET(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    try {
        const { id } = await context.params;
        if (!isUuid(id)) return json({ error: "Invalid mixtape id." }, 400);
        const userId = new URL(request.url).searchParams.get("userId")?.trim() || "";
        const auth = await requireMixtapeRequestUser(request, { userId }, `/api/mixtapes/${id}/tracklist`);
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        const supabase = getSupabaseServerClient();
        const mixtape = await supabase.from("mixtapes").select("user_id").eq("id", id).maybeSingle();
        if (mixtape.error || !mixtape.data) return json({ error: "Mixtape not found." }, 404);
        const owner = await requireMixtapeOwner(auth.userId, mixtape.data.user_id);
        if (!owner.ok) return json({ error: owner.error }, owner.status);
        const rows = await supabase
            .from("mixtape_tracklist_segments")
            .select("*")
            .eq("mixtape_id", id)
            .order("position", { ascending: true });
        if (rows.error) return json({ error: getErrorMessage(rows.error) }, 500);
        return json({ segments: (rows.data || []).map((row) => mapSegmentRow(row as Record<string, unknown>)) });
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}

export async function PUT(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    try {
        const { id } = await context.params;
        if (!isUuid(id)) return json({ error: "Invalid mixtape id." }, 400);
        const body = await request.json().catch(() => ({})) as Record<string, unknown>;
        const auth = await requireMixtapeRequestCreator(request, body, `/api/mixtapes/${id}/tracklist`, {
            requireUploadUnlocked: true,
        });
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        const supabase = getSupabaseServerClient();
        const mixtape = await supabase.from("mixtapes").select("user_id").eq("id", id).maybeSingle();
        if (mixtape.error || !mixtape.data) return json({ error: "Mixtape not found." }, 404);
        const owner = await requireMixtapeOwner(auth.userId, mixtape.data.user_id);
        if (!owner.ok) return json({ error: owner.error }, owner.status);

        const rawSegments = Array.isArray(body.segments) ? body.segments : [];
        const segments = rawSegments.map((entry, index) => {
            const row = entry as Record<string, unknown>;
            const position = Math.max(1, Number(row.position) || index + 1);
            const startMs = Math.max(0, Number(row.startMs ?? row.start_ms) || 0);
            const endRaw = row.endMs ?? row.end_ms;
            const endMs = endRaw == null || endRaw === "" ? null : Number(endRaw);
            return {
                mixtape_id: id,
                user_id: auth.userId,
                position,
                start_ms: startMs,
                end_ms: endMs != null && !Number.isNaN(endMs) ? endMs : null,
                segment_title: String(row.segmentTitle ?? row.segment_title ?? "").slice(0, 300),
                featured_artist_name: String(row.featuredArtistName ?? row.featured_artist_name ?? "").slice(0, 200),
                isrc: String(row.isrc || "").slice(0, 20),
                recording_rights_holder_ref: String(row.recordingRightsHolderRef ?? row.recording_rights_holder_ref ?? "").slice(0, 200),
                composition_rights_holder_ref: String(row.compositionRightsHolderRef ?? row.composition_rights_holder_ref ?? "").slice(0, 200),
                claim_status: String(row.claimStatus ?? row.claim_status ?? "unreviewed").slice(0, 40),
            };
        });

        const del = await supabase.from("mixtape_tracklist_segments").delete().eq("mixtape_id", id);
        if (del.error) return json({ error: getErrorMessage(del.error) }, 500);
        if (segments.length > 0) {
            const insert = await supabase.from("mixtape_tracklist_segments").insert(segments).select("*");
            if (insert.error) return json({ error: getErrorMessage(insert.error) }, 500);
            return json({
                segments: (insert.data || []).map((row) => mapSegmentRow(row as Record<string, unknown>)),
            });
        }
        return json({ segments: [] });
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}