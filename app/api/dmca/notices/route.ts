import { NextResponse } from "next/server";
import { isAdminUserId } from "@/lib/admin-auth";
import { createCopyrightNotification, redactClaimantContactForCreator } from "@/lib/copyright-notifications-server";
import { DMCA_NOTICE_KINDS, DMCA_NOTICE_STATUSES } from "@/lib/dmca-types";
import { getSessionTokensFromRecord, requireMatchingUserId } from "@/lib/request-auth";
import { getErrorMessage, getSupabaseServerClient, isUuid } from "@/lib/server-supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: Record<string, unknown>, status = 200) {
    return NextResponse.json(body, { status });
}

const STATUTORY_DAYS_DEFAULT = 14;

export async function GET(request: Request) {
    try {
        const url = new URL(request.url);
        const userId = url.searchParams.get("userId")?.trim() || "";
        if (!isUuid(userId)) return json({ error: "userId required." }, 401);
        const auth = await requireMatchingUserId(request, "/api/dmca/notices", userId);
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        const admin = await isAdminUserId(auth.userId);
        const supabase = getSupabaseServerClient();
        if (!admin) {
            const affected = await supabase
                .from("dmca_notices")
                .select("id,content_type,content_id,status,notice_kind,takedown_applied_at,restoration_at,created_at,updated_at")
                .eq("affected_user_id", auth.userId)
                .order("created_at", { ascending: false })
                .limit(50);
            if (affected.error) return json({ error: getErrorMessage(affected.error) }, 500);
            return json({ notices: affected.data || [] });
        }
        const all = await supabase.from("dmca_notices").select("*").order("created_at", { ascending: false }).limit(100);
        if (all.error) return json({ error: getErrorMessage(all.error) }, 500);
        return json({ notices: all.data || [] });
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}

export async function POST(request: Request) {
    try {
        const body = await request.json().catch(() => ({})) as Record<string, unknown>;
        const userId = String(body.userId || body.user_id || "").trim();
        const auth = userId && isUuid(userId)
            ? await requireMatchingUserId(request, "/api/dmca/notices", userId, getSessionTokensFromRecord(body))
            : null;
        const contentType = String(body.contentType || body.content_type || "").trim();
        const contentId = String(body.contentId || body.content_id || "").trim();
        if (!contentType || !isUuid(contentId)) {
            return json({ error: "contentType and contentId are required." }, 400);
        }
        const noticeKind = String(body.noticeKind || body.notice_kind || "formal_dmca");
        if (!(DMCA_NOTICE_KINDS as readonly string[]).includes(noticeKind)) {
            return json({ error: "Invalid notice kind." }, 400);
        }
        const submitterName = String(body.submitterName || body.submitter_name || "").slice(0, 300);
        const submitterEmail = String(body.submitterEmail || body.submitter_email || "").slice(0, 320);
        const noticeBody = String(body.noticeBody || body.notice_body || "").slice(0, 20000);
        if (!submitterName || !submitterEmail || noticeBody.length < 20) {
            return json({ error: "DMCA notices require claimant name, email, and a notice statement." }, 400);
        }
        const deadline = new Date();
        deadline.setDate(deadline.getDate() + STATUTORY_DAYS_DEFAULT);
        const row = {
            content_type: contentType,
            content_id: contentId,
            submitter_name: submitterName,
            submitter_email: submitterEmail,
            notice_body: noticeBody,
            notice_kind: noticeKind,
            status: "received",
            evidence: typeof body.evidence === "object" && body.evidence ? body.evidence : {},
            submitter_verified: Boolean(body.submitterVerified),
            affected_user_id: isUuid(String(body.affectedUserId || "")) ? String(body.affectedUserId) : auth?.userId || null,
            statutory_deadline_at: deadline.toISOString(),
        };
        const supabase = getSupabaseServerClient();
        const insert = await supabase.from("dmca_notices").insert(row).select("*").single();
        if (insert.error || !insert.data) return json({ error: getErrorMessage(insert.error) }, 500);
        await supabase.from("dmca_notice_events").insert({
            notice_id: insert.data.id,
            actor_user_id: auth?.userId || null,
            event_type: "received",
            note: "Formal DMCA notice received (distinct from ordinary copyright claims).",
            payload: {},
        });
        const affectedUserId = String(insert.data.affected_user_id || "");
        if (isUuid(affectedUserId)) {
            await createCopyrightNotification({
                recipientUserId: affectedUserId,
                notificationType: "dmca_notice_received",
                title: "Copyright notice received",
                body: "A formal DMCA notice was filed affecting your content. Review status in your creator dashboard.",
                contentType,
                contentId,
                dmcaNoticeId: String(insert.data.id),
            });
        }
        const responseNotice = auth?.userId === affectedUserId
            ? redactClaimantContactForCreator(insert.data as Record<string, unknown>)
            : insert.data;
        return json({ notice: responseNotice }, 201);
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}