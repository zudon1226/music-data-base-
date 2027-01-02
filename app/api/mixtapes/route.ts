import { NextResponse } from "next/server";
import { mapMixtapeRow, type MixtapeKind } from "@/lib/mixtape-types";
import { MIXTAPE_COLUMNS } from "@/lib/mixtape-data";
import { requireMixtapeRequestCreator } from "@/lib/mixtape-route-auth";
import { assertMixtapeDraftUploadAllowed } from "@/lib/mixtape-publish-server";
import { getErrorMessage, getSupabaseServerClient, isUuid } from "@/lib/server-supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonResponse(body: Record<string, unknown>, status = 200) {
    return NextResponse.json(body, { status });
}

function readMixtapeKind(value: unknown): MixtapeKind {
    return value === "dj_continuous" ? "dj_continuous" : "artist_multitrack";
}

export async function POST(request: Request) {
    try {
        const body = await request.json().catch(() => ({})) as Record<string, unknown>;
        const auth = await requireMixtapeRequestCreator(request, body, "/api/mixtapes", {
            requireUploadUnlocked: true,
        });
        if (!auth.ok) return jsonResponse({ error: auth.error }, auth.status);

        const kind = readMixtapeKind(body.mixtapeKind ?? body.mixtape_kind);
        const title = String(body.title || "").trim();
        if (title.length < 1 || title.length > 160) {
            return jsonResponse({ error: "Mixtape title is required (max 160 characters)." }, 400);
        }

        const draftBasis = kind === "dj_continuous" ? "pending_review" : "creator_attestation";
        const draftCheck = assertMixtapeDraftUploadAllowed({ upload_rights_basis: draftBasis });
        if (!draftCheck.ok) return jsonResponse({ error: draftCheck.error }, draftCheck.status);

        const insertRow: Record<string, unknown> = {
            user_id: auth.userId,
            title,
            description: String(body.description || "").slice(0, 8000),
            genre: String(body.genre || "").slice(0, 100),
            category_id: isUuid(String(body.categoryId || "")) ? String(body.categoryId) : null,
            explicit_content: Boolean(body.explicitContent),
            status: "draft",
            mixtape_kind: kind,
            upload_rights_basis: draftBasis,
            copyright_review_status: kind === "dj_continuous" ? "pending" : "not_required",
            allow_public_streaming: kind !== "dj_continuous",
            allow_download: false,
            allow_monetization: false,
            dj_display_name: String(body.djDisplayName || body.dj_display_name || "").slice(0, 200),
            selector_display_name: String(body.selectorDisplayName || body.selector_display_name || "").slice(0, 200),
            sound_system_name: String(body.soundSystemName || body.sound_system_name || "").slice(0, 200),
            event_name: String(body.eventName || body.event_name || "").slice(0, 200),
            recorded_at: body.recordedAt || body.recorded_at || null,
        };

        const supabase = getSupabaseServerClient();
        const result = await supabase.from("mixtapes").insert(insertRow).select(MIXTAPE_COLUMNS).single();
        if (result.error || !result.data) {
            return jsonResponse({ error: getErrorMessage(result.error) || "Could not create mixtape." }, 500);
        }
        return jsonResponse({ mixtape: mapMixtapeRow(result.data as unknown as Record<string, unknown>) }, 201);
    }
    catch (error) {
        console.error("[api/mixtapes] POST failed:", error);
        return jsonResponse({ error: getErrorMessage(error) }, 500);
    }
}