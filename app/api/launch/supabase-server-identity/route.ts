import { buildSupabaseServerIdentityPayload } from "@/lib/supabase-launch-server-identity";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
    try {
        const payload = buildSupabaseServerIdentityPayload();
        return NextResponse.json(payload);
    }
    catch {
        return NextResponse.json({ ok: false, error: "configuration_invalid" }, { status: 503 });
    }
}