import { NextResponse } from "next/server";
import { isAdminUserId } from "@/lib/admin-auth";
import { createCopyrightNotification } from "@/lib/copyright-notifications-server";
import { DMCA_NOTICE_STATUSES } from "@/lib/dmca-types";
import { canRecordRepeatInfringerViolation, recommendedEnforcementAction } from "@/lib/repeat-infringer-policy";
import { getSessionTokensFromRecord, requireMatchingUserId } from "@/lib/request-auth";
import { getErrorMessage, getSupabaseServerClient, isUuid } from "@/lib/server-supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: Record<string, unknown>, status = 200) {
    return NextResponse.json(body, { status });
}

export async function PATCH(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    try {
        const { id } = await context.params;
        if (!isUuid(id)) return json({ error: "Invalid notice id." }, 400);
        const body = await request.json().catch(() => ({})) as Record<string, unknown>;
        const userId = String(body.userId || "").trim();
        if (!isUuid(userId)) return json({ error: "Sign in required." }, 401);
        const auth = await requireMatchingUserId(request, `/api/dmca/notices/${id}`, userId, getSessionTokensFromRecord(body));
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        if (!(await isAdminUserId(auth.userId))) return json({ error: "Admin review required." }, 403);

        const status = String(body.status || "").trim();
        if (status && !(DMCA_NOTICE_STATUSES as readonly string[]).includes(status)) {
            return json({ error: "Invalid DMCA notice status." }, 400);
        }
        const action = String(body.action || "").trim();
        const supabase = getSupabaseServerClient();
        const existing = await supabase.from("dmca_notices").select("*").eq("id", id).maybeSingle();
        if (existing.error || !existing.data) return json({ error: "Notice not found." }, 404);

        const updates: Record<string, unknown> = { updated_at: new Date().toISOString(), reviewer_user_id: auth.userId };
        if (status) updates.status = status;
        if (action === "apply_takedown") {
            updates.status = "actioned";
            updates.takedown_applied_at = new Date().toISOString();
        }
        if (action === "restore_content") {
            updates.restoration_at = new Date().toISOString();
            updates.status = "processing";
        }
        if (body.submitterVerified != null) updates.submitter_verified = Boolean(body.submitterVerified);

        const update = await supabase.from("dmca_notices").update(updates).eq("id", id).select("*").single();
        if (update.error || !update.data) return json({ error: getErrorMessage(update.error) }, 500);

        await supabase.from("dmca_notice_events").insert({
            notice_id: id,
            actor_user_id: auth.userId,
            event_type: action || status || "updated",
            note: String(body.note || "Administrative DMCA review."),
            payload: updates,
        });

        const affectedUserId = String(update.data.affected_user_id || "");
        if (isUuid(affectedUserId)) {
            if (action === "apply_takedown") {
                await createCopyrightNotification({
                    recipientUserId: affectedUserId,
                    notificationType: "dmca_takedown",
                    title: "Content restricted",
                    body: "Your content was restricted following a processed DMCA notice.",
                    contentType: String(update.data.content_type),
                    contentId: String(update.data.content_id),
                    dmcaNoticeId: id,
                });
                if (canRecordRepeatInfringerViolation({ sourceType: "dmca_notice", sourceStatus: "actioned" })) {
                    await supabase.from("repeat_infringer_violations").insert({
                        user_id: affectedUserId,
                        source_type: "dmca_notice",
                        source_id: id,
                        status: "confirmed",
                    });
                    const countResult = await supabase
                        .from("repeat_infringer_violations")
                        .select("id", { count: "exact", head: true })
                        .eq("user_id", affectedUserId)
                        .eq("status", "confirmed");
                    const count = countResult.count || 1;
                    const recommended = recommendedEnforcementAction(count);
                    if (recommended) {
                        await supabase.from("repeat_infringer_actions").insert({
                            user_id: affectedUserId,
                            action_type: recommended,
                            note: "Auto-recommended from repeat-infringer policy (admin may appeal).",
                            actor_user_id: auth.userId,
                        });
                    }
                }
            }
            if (action === "restore_content") {
                await createCopyrightNotification({
                    recipientUserId: affectedUserId,
                    notificationType: "dmca_restoration",
                    title: "Content restoration",
                    body: "Your content may be eligible for restoration following counter-notification review.",
                    contentType: String(update.data.content_type),
                    contentId: String(update.data.content_id),
                    dmcaNoticeId: id,
                });
            }
        }

        if (update.data.content_type === "mixtape" && action === "apply_takedown") {
            await supabase.from("mixtapes").update({
                moderation_state: "removed",
                upload_rights_basis: "blocked",
                allow_public_streaming: false,
            }).eq("id", String(update.data.content_id));
        }

        return json({ notice: update.data });
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}