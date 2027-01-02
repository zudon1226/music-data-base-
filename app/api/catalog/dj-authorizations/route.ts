import { NextResponse } from "next/server";
import { isAdminUserId } from "@/lib/admin-auth";
import { requireMatchingUserId, getSessionTokensFromRecord } from "@/lib/request-auth";
import { getErrorMessage, getSupabaseServerClient, isUuid } from "@/lib/server-supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: Record<string, unknown>, status = 200) {
    return NextResponse.json(body, { status });
}

export async function GET(request: Request) {
    try {
        const url = new URL(request.url);
        const userId = url.searchParams.get("userId")?.trim() || "";
        if (!isUuid(userId)) return json({ error: "userId required." }, 401);
        const auth = await requireMatchingUserId(request, "/api/catalog/dj-authorizations", userId);
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        const supabase = getSupabaseServerClient();
        const admin = await isAdminUserId(auth.userId);
        if (admin) {
            const all = await supabase.from("catalog_recording_dj_authorizations").select("*").limit(200);
            if (all.error) return json({ error: getErrorMessage(all.error) }, 500);
            return json({ authorizations: all.data || [] });
        }
        const holder = await supabase
            .from("rights_holder_accounts")
            .select("id")
            .eq("user_id", auth.userId)
            .eq("verification_status", "verified")
            .maybeSingle();
        if (holder.error || !holder.data) {
            return json({ authorizations: [], note: "No verified rights-holder account." });
        }
        const rows = await supabase
            .from("catalog_recording_dj_authorizations")
            .select("*")
            .eq("rights_holder_id", holder.data.id);
        if (rows.error) return json({ error: getErrorMessage(rows.error) }, 500);
        return json({ authorizations: rows.data || [] });
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}

export async function POST(request: Request) {
    try {
        const body = await request.json().catch(() => ({})) as Record<string, unknown>;
        const userId = String(body.userId || body.user_id || "").trim();
        if (!isUuid(userId)) return json({ error: "Sign in required." }, 401);
        const auth = await requireMatchingUserId(
            request,
            "/api/catalog/dj-authorizations",
            userId,
            getSessionTokensFromRecord(body),
        );
        if (!auth.ok) return json({ error: auth.error }, auth.status);

        const supabase = getSupabaseServerClient();
        const holder = await supabase
            .from("rights_holder_accounts")
            .select("id, scope_recording, scope_composition, verification_status")
            .eq("user_id", auth.userId)
            .maybeSingle();
        if (holder.error || !holder.data || holder.data.verification_status !== "verified") {
            return json({ error: "Verified rights-holder account required." }, 403);
        }
        if (!holder.data.scope_recording) {
            return json({
                error: "Recording scope required. Composition rights alone do not authorize master recordings for DJ mixes.",
            }, 403);
        }

        const row = {
            rights_holder_id: holder.data.id,
            song_id: isUuid(String(body.songId || "")) ? String(body.songId) : null,
            recording_title: String(body.recordingTitle || "").slice(0, 300),
            isrc: String(body.isrc || "").slice(0, 20),
            composition_rights_note: String(body.compositionRightsNote || "").slice(0, 2000),
            authorized_for_dj_mix: Boolean(body.authorizedForDjMix),
            territories: Array.isArray(body.territories) ? body.territories.map(String) : [],
            expires_at: body.expiresAt || null,
            granted_by_user_id: auth.userId,
        };
        const insert = await supabase.from("catalog_recording_dj_authorizations").insert(row).select("*").single();
        if (insert.error) return json({ error: getErrorMessage(insert.error) }, 500);
        return json({ authorization: insert.data }, 201);
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}