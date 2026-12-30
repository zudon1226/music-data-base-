import { NextResponse } from "next/server";
import { isAdminUserId } from "@/lib/admin-auth";
import { createCopyrightNotification } from "@/lib/copyright-notifications-server";
import { DMCA_COUNTER_STATUSES } from "@/lib/dmca-types";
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
        const auth = await requireMatchingUserId(request, "/api/dmca/counter-notifications", userId);
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        const supabase = getSupabaseServerClient();
        const admin = await isAdminUserId(auth.userId);
        let query = supabase.from("dmca_counter_notifications").select("*").order("created_at", { ascending: false }).limit(100);
        if (!admin) query = query.eq("submitter_user_id", auth.userId);
        const result = await query;
        if (result.error) return json({ error: getErrorMessage(result.error) }, 500);
        return json({ counterNotifications: result.data || [] });
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}

export async function POST(request: Request) {
    try {
        const body = await request.json().catch(() => ({})) as Record<string, unknown>;
        const userId = String(body.userId || "").trim();
        if (!isUuid(userId)) return json({ error: "Sign in to submit a counter-notification." }, 401);
        const auth = await requireMatchingUserId(request, "/api/dmca/counter-notifications", userId, getSessionTokensFromRecord(body));
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        const noticeId = String(body.noticeId || body.notice_id || "").trim();
        if (!isUuid(noticeId)) return json({ error: "noticeId required." }, 400);
        const counterBody = String(body.counterBody || body.counter_body || "").slice(0, 20000);
        if (counterBody.length < 20) return json({ error: "Counter-notification statement is required." }, 400);
        const supabase = getSupabaseServerClient();
        const notice = await supabase.from("dmca_notices").select("id,affected_user_id,content_type,content_id").eq("id", noticeId).maybeSingle();
        if (notice.error || !notice.data) return json({ error: "DMCA notice not found." }, 404);
        if (String(notice.data.affected_user_id) !== auth.userId && !(await isAdminUserId(auth.userId))) {
            return json({ error: "Only the affected creator may file this counter-notification." }, 403);
        }
        const insert = await supabase.from("dmca_counter_notifications").insert({
            notice_id: noticeId,
            submitter_user_id: auth.userId,
            counter_body: counterBody,
            status: "received",
        }).select("*").single();
        if (insert.error) return json({ error: getErrorMessage(insert.error) }, 500);
        await supabase.from("dmca_notice_events").insert({
            notice_id: noticeId,
            actor_user_id: auth.userId,
            event_type: "counter_notification",
            note: "Counter-notification filed.",
            payload: {},
        });
        await createCopyrightNotification({
            recipientUserId: auth.userId,
            notificationType: "dmca_counter_notification",
            title: "Counter-notification received",
            body: "Your counter-notification is queued for administrative review.",
            dmcaNoticeId: noticeId,
            contentType: String(notice.data.content_type),
            contentId: String(notice.data.content_id),
        });
        return json({ counterNotification: insert.data }, 201);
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
        const auth = await requireMatchingUserId(request, "/api/dmca/counter-notifications", userId, getSessionTokensFromRecord(body));
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        if (!(await isAdminUserId(auth.userId))) return json({ error: "Admin review required." }, 403);
        const id = String(body.id || "").trim();
        if (!isUuid(id)) return json({ error: "id required." }, 400);
        const status = String(body.status || "");
        if (!(DMCA_COUNTER_STATUSES as readonly string[]).includes(status)) {
            return json({ error: "Invalid counter-notification status." }, 400);
        }
        const supabase = getSupabaseServerClient();
        const update = await supabase.from("dmca_counter_notifications").update({ status, updated_at: new Date().toISOString() })
            .eq("id", id).select("*").single();
        if (update.error) return json({ error: getErrorMessage(update.error) }, 500);
        return json({ counterNotification: update.data });
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}