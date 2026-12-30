import { NextResponse } from "next/server";
import { isAdminUserId } from "@/lib/admin-auth";
import { getSessionTokensFromRecord, requireMatchingUserId } from "@/lib/request-auth";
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
        const auth = await requireMatchingUserId(request, "/api/copyright/disputes", userId);
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        const supabase = getSupabaseServerClient();
        const admin = await isAdminUserId(auth.userId);
        let query = supabase.from("copyright_disputes").select("*").order("created_at", { ascending: false }).limit(100);
        if (!admin) query = query.eq("submitter_user_id", auth.userId);
        const result = await query;
        if (result.error) return json({ error: getErrorMessage(result.error) }, 500);
        return json({ disputes: result.data || [] });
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
        const auth = await requireMatchingUserId(request, "/api/copyright/disputes", userId, getSessionTokensFromRecord(body));
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        const claimId = String(body.claimId || body.claim_id || "").trim();
        if (!isUuid(claimId)) return json({ error: "claimId required." }, 400);
        const row = {
            claim_id: claimId,
            submitter_user_id: auth.userId,
            status: "open",
            statement: String(body.statement || "").slice(0, 8000),
            evidence: typeof body.evidence === "object" && body.evidence ? body.evidence : {},
        };
        const supabase = getSupabaseServerClient();
        const insert = await supabase.from("copyright_disputes").insert(row).select("*").single();
        if (insert.error) return json({ error: getErrorMessage(insert.error) }, 500);
        await supabase.from("copyright_claim_events").insert({
            claim_id: claimId,
            actor_user_id: auth.userId,
            event_type: "dispute_opened",
            note: "Dispute filed.",
            payload: {},
        });
        return json({ dispute: insert.data }, 201);
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}