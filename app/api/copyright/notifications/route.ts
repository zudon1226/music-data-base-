import { NextResponse } from "next/server";
import { requireMatchingUserId } from "@/lib/request-auth";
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
        const auth = await requireMatchingUserId(request, "/api/copyright/notifications", userId);
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        const supabase = getSupabaseServerClient();
        const result = await supabase
            .from("copyright_notifications")
            .select("id,notification_type,title,body,content_type,content_id,claim_id,dmca_notice_id,read_at,created_at")
            .eq("recipient_user_id", auth.userId)
            .order("created_at", { ascending: false })
            .limit(50);
        if (result.error) return json({ error: getErrorMessage(result.error) }, 500);
        return json({ notifications: result.data || [] });
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}

export async function PATCH(request: Request) {
    try {
        const body = await request.json().catch(() => ({})) as Record<string, unknown>;
        const userId = String(body.userId || "").trim();
        if (!isUuid(userId)) return json({ error: "Sign in required." }, 401);
        const auth = await requireMatchingUserId(request, "/api/copyright/notifications", userId);
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        const id = String(body.id || "").trim();
        if (!isUuid(id)) return json({ error: "id required." }, 400);
        const supabase = getSupabaseServerClient();
        const update = await supabase
            .from("copyright_notifications")
            .update({ read_at: new Date().toISOString() })
            .eq("id", id)
            .eq("recipient_user_id", auth.userId)
            .select("id,read_at")
            .maybeSingle();
        if (update.error) return json({ error: getErrorMessage(update.error) }, 500);
        return json({ notification: update.data });
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}