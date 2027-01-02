import { NextResponse } from "next/server";
import { isAdminUserId } from "@/lib/admin-auth";
import { RIGHTS_HOLDER_VERIFICATION_STATUSES } from "@/lib/copyright-types";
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
        const auth = await requireMatchingUserId(request, "/api/rights-holders", userId);
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        const supabase = getSupabaseServerClient();
        const result = await supabase.from("rights_holder_accounts").select("*").eq("user_id", auth.userId).maybeSingle();
        if (result.error) return json({ error: getErrorMessage(result.error) }, 500);
        return json({ account: result.data || null });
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
        const auth = await requireMatchingUserId(request, "/api/rights-holders", userId, getSessionTokensFromRecord(body));
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        const supabase = getSupabaseServerClient();
        const existing = await supabase.from("rights_holder_accounts").select("id").eq("user_id", auth.userId).maybeSingle();
        if (existing.data?.id) return json({ error: "Rights-holder account already exists. Await verification." }, 409);
        const row = {
            user_id: auth.userId,
            organization_name: String(body.organizationName || body.organization_name || "").slice(0, 300),
            verification_status: "pending",
            scope_recording: Boolean(body.scopeRecording ?? body.scope_recording),
            scope_composition: Boolean(body.scopeComposition ?? body.scope_composition),
        };
        if (!row.scope_recording && !row.scope_composition) {
            return json({ error: "Select recording and/or composition scope for verification." }, 400);
        }
        const insert = await supabase.from("rights_holder_accounts").insert(row).select("*").single();
        if (insert.error) return json({ error: getErrorMessage(insert.error) }, 500);
        return json({ account: insert.data }, 201);
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}

export async function PATCH(request: Request) {
    try {
        const body = await request.json().catch(() => ({})) as Record<string, unknown>;
        const userId = String(body.userId || body.user_id || "").trim();
        if (!isUuid(userId)) return json({ error: "Sign in required." }, 401);
        const auth = await requireMatchingUserId(request, "/api/rights-holders", userId, getSessionTokensFromRecord(body));
        if (!auth.ok) return json({ error: auth.error }, auth.status);
        const admin = await isAdminUserId(auth.userId);
        if (!admin) return json({ error: "Admin verification required." }, 403);
        const accountId = String(body.accountId || body.account_id || "").trim();
        if (!isUuid(accountId)) return json({ error: "accountId required." }, 400);
        const status = String(body.verificationStatus || body.verification_status || "").trim();
        if (!(RIGHTS_HOLDER_VERIFICATION_STATUSES as readonly string[]).includes(status)) {
            return json({ error: "Invalid verification status." }, 400);
        }
        const supabase = getSupabaseServerClient();
        const update = await supabase.from("rights_holder_accounts").update({
            verification_status: status,
            updated_at: new Date().toISOString(),
        }).eq("id", accountId).select("*").single();
        if (update.error) return json({ error: getErrorMessage(update.error) }, 500);
        return json({ account: update.data });
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}