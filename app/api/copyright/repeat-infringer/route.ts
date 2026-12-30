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
        const targetUserId = url.searchParams.get("targetUserId")?.trim() || userId;
        if (!isUuid(userId)) return json({ error: "userId required." }, 401);
        const auth = await requireMatchingUserId(request, "/api/copyright/repeat-infringer", userId);
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        const admin = await isAdminUserId(auth.userId);
        if (!admin && targetUserId !== auth.userId) {
            return json({ error: "Forbidden." }, 403);
        }
        const supabase = getSupabaseServerClient();
        const [violations, actions] = await Promise.all([
            supabase.from("repeat_infringer_violations").select("*").eq("user_id", targetUserId).order("created_at", { ascending: false }).limit(50),
            supabase.from("repeat_infringer_actions").select("*").eq("user_id", targetUserId).order("created_at", { ascending: false }).limit(50),
        ]);
        if (violations.error || actions.error) {
            return json({ error: getErrorMessage(violations.error || actions.error) }, 500);
        }
        return json({ violations: violations.data || [], actions: actions.data || [] });
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}

export async function POST(request: Request) {
    try {
        const body = await request.json().catch(() => ({})) as Record<string, unknown>;
        const userId = String(body.userId || "").trim();
        if (!isUuid(userId)) return json({ error: "Sign in required." }, 401);
        const auth = await requireMatchingUserId(request, "/api/copyright/repeat-infringer", userId, getSessionTokensFromRecord(body));
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        if (!(await isAdminUserId(auth.userId))) return json({ error: "Admin review required." }, 403);
        const targetUserId = String(body.targetUserId || "").trim();
        if (!isUuid(targetUserId)) return json({ error: "targetUserId required." }, 400);
        const actionType = String(body.actionType || "warning");
        const supabase = getSupabaseServerClient();
        const insert = await supabase.from("repeat_infringer_actions").insert({
            user_id: targetUserId,
            action_type: actionType,
            active: true,
            note: String(body.note || "").slice(0, 2000),
            actor_user_id: auth.userId,
            expires_at: body.expiresAt || null,
        }).select("*").single();
        if (insert.error) return json({ error: getErrorMessage(insert.error) }, 500);
        return json({ action: insert.data }, 201);
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}