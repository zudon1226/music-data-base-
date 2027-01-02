import { NextResponse } from "next/server";
import { isAdminUserId } from "@/lib/admin-auth";
import { COPYRIGHT_CLAIM_STATUSES } from "@/lib/copyright-types";
import { requireMatchingUserId, getSessionTokensFromRecord } from "@/lib/request-auth";
import { getErrorMessage, getSupabaseServerClient, isUuid } from "@/lib/server-supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: Record<string, unknown>, status = 200) {
    return NextResponse.json(body, { status });
}

function readUserId(body: Record<string, unknown>) {
    return String(body.userId || body.user_id || "").trim();
}

export async function GET(request: Request) {
    try {
        const url = new URL(request.url);
        const userId = url.searchParams.get("userId")?.trim() || "";
        if (!isUuid(userId)) return json({ error: "userId required." }, 401);
        const auth = await requireMatchingUserId(request, "/api/copyright/claims", userId);
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        const admin = await isAdminUserId(auth.userId);
        const supabase = getSupabaseServerClient();
        let query = supabase.from("copyright_claims").select("*").order("created_at", { ascending: false }).limit(100);
        if (!admin) {
            query = query.or(`claimant_user_id.eq.${auth.userId}`);
        }
        const result = await query;
        if (result.error) return json({ error: getErrorMessage(result.error) }, 500);
        return json({ claims: result.data || [] });
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}

export async function POST(request: Request) {
    try {
        const body = await request.json().catch(() => ({})) as Record<string, unknown>;
        const userId = readUserId(body);
        if (!isUuid(userId)) return json({ error: "Sign in to file a copyright claim." }, 401);
        const auth = await requireMatchingUserId(request, "/api/copyright/claims", userId, getSessionTokensFromRecord(body));
        if (!auth.ok) return json({ error: auth.error }, auth.status);

        const contentType = String(body.contentType || body.content_type || "").trim();
        const contentId = String(body.contentId || body.content_id || "").trim();
        if (!contentType || !isUuid(contentId)) {
            return json({ error: "contentType and contentId are required." }, 400);
        }
        const status = String(body.status || "open");
        if (!(COPYRIGHT_CLAIM_STATUSES as readonly string[]).includes(status)) {
            return json({ error: "Invalid claim status." }, 400);
        }

        const admin = await isAdminUserId(auth.userId);
        const rightsHolderId = isUuid(String(body.rightsHolderId || "")) ? String(body.rightsHolderId) : null;
        if (rightsHolderId && !admin) {
            const holder = await getSupabaseServerClient()
                .from("rights_holder_accounts")
                .select("id")
                .eq("id", rightsHolderId)
                .eq("user_id", auth.userId)
                .eq("verification_status", "verified")
                .maybeSingle();
            if (holder.error || !holder.data) {
                return json({ error: "Verified rights-holder scope required for this claim." }, 403);
            }
        }

        const row = {
            content_type: contentType,
            content_id: contentId,
            claimant_user_id: auth.userId,
            claimant_rights_holder_id: rightsHolderId,
            status,
            policy_action_applied: String(body.policyAction || body.policy_action_applied || "").slice(0, 80),
            territory: String(body.territory || "").slice(0, 8),
            evidence: typeof body.evidence === "object" && body.evidence ? body.evidence : {},
        };
        const supabase = getSupabaseServerClient();
        const insert = await supabase.from("copyright_claims").insert(row).select("*").single();
        if (insert.error || !insert.data) return json({ error: getErrorMessage(insert.error) }, 500);
        await supabase.from("copyright_claim_events").insert({
            claim_id: insert.data.id,
            actor_user_id: auth.userId,
            event_type: "created",
            note: "Claim created via API.",
            payload: {},
        });
        return json({ claim: insert.data }, 201);
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}