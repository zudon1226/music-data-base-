import { NextResponse } from "next/server";
import { isAdminUserId } from "@/lib/admin-auth";
import { COPYRIGHT_CLAIM_STATUSES } from "@/lib/copyright-types";
import { getSessionTokensFromRecord, requireMatchingUserId } from "@/lib/request-auth";
import { getErrorMessage, getSupabaseServerClient, isUuid } from "@/lib/server-supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: Record<string, unknown>, status = 200) {
    return NextResponse.json(body, { status });
}

const ADMIN_STATUS_MAP: Record<string, string> = {
    reviewing: "reviewing",
    resolved: "resolved",
    rejected: "rejected",
    open: "open",
    upheld: "upheld",
    withdrawn: "withdrawn",
};

export async function PATCH(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    try {
        const { id } = await context.params;
        if (!isUuid(id)) return json({ error: "Invalid claim id." }, 400);
        const body = await request.json().catch(() => ({})) as Record<string, unknown>;
        const userId = String(body.userId || body.user_id || "").trim();
        if (!isUuid(userId)) return json({ error: "Sign in required." }, 401);
        const auth = await requireMatchingUserId(request, `/api/copyright/claims/${id}`, userId, getSessionTokensFromRecord(body));
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        const admin = await isAdminUserId(auth.userId);
        if (!admin) return json({ error: "Admin review required." }, 403);

        const nextStatus = ADMIN_STATUS_MAP[String(body.status || "").toLowerCase()];
        if (!nextStatus || !(COPYRIGHT_CLAIM_STATUSES as readonly string[]).includes(nextStatus)) {
            return json({ error: "Invalid claim status for review." }, 400);
        }
        const supabase = getSupabaseServerClient();
        const update = await supabase.from("copyright_claims").update({
            status: nextStatus,
            updated_at: new Date().toISOString(),
        }).eq("id", id).select("*").single();
        if (update.error || !update.data) return json({ error: getErrorMessage(update.error) }, 500);
        await supabase.from("copyright_claim_events").insert({
            claim_id: id,
            actor_user_id: auth.userId,
            event_type: "status_changed",
            note: `Status set to ${nextStatus}.`,
            payload: { status: nextStatus },
        });
        return json({ claim: update.data });
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}