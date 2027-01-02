import { getSupabaseServerClient } from "@/lib/server-supabase";

export type CopyrightNotificationInput = {
    recipientUserId: string;
    notificationType: string;
    title: string;
    body: string;
    contentType?: string;
    contentId?: string | null;
    claimId?: string | null;
    dmcaNoticeId?: string | null;
    redactedPublic?: boolean;
};

export async function createCopyrightNotification(input: CopyrightNotificationInput) {
    const supabase = getSupabaseServerClient();
    const row = {
        recipient_user_id: input.recipientUserId,
        notification_type: input.notificationType,
        title: input.title.slice(0, 300),
        body: input.body.slice(0, 4000),
        content_type: input.contentType || "",
        content_id: input.contentId || null,
        claim_id: input.claimId || null,
        dmca_notice_id: input.dmcaNoticeId || null,
        redacted_public: input.redactedPublic !== false,
    };
    const insert = await supabase.from("copyright_notifications").insert(row).select("*").single();
    if (insert.error) {
        return { ok: false as const, error: insert.error.message || "Could not create notification." };
    }
    return { ok: true as const, notification: insert.data };
}

export function redactClaimantContactForCreator<T extends Record<string, unknown>>(notice: T) {
    return {
        ...notice,
        submitter_email: "[redacted]",
        submitter_name: notice.submitter_verified ? notice.submitter_name : "[pending verification]",
    };
}