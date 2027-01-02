import { NextResponse } from "next/server";
import { isAdminUserId } from "@/lib/admin-auth";
import { runFingerprintJob } from "@/lib/content-fingerprint";
import { requireMixtapeOwner } from "@/lib/mixtape-access";
import { requireMixtapeRequestCreator } from "@/lib/mixtape-route-auth";
import { getErrorMessage, getSupabaseServerClient, isUuid } from "@/lib/server-supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: Record<string, unknown>, status = 200) {
    return NextResponse.json(body, { status });
}

export async function POST(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    try {
        const { id } = await context.params;
        if (!isUuid(id)) return json({ error: "Invalid mixtape id." }, 400);
        const body = await request.json().catch(() => ({})) as Record<string, unknown>;
        const auth = await requireMixtapeRequestCreator(request, body, `/api/mixtapes/${id}/fingerprint`);
        if (!auth.ok) return json({ error: auth.error }, auth.status);

        const provider = String(body.provider || "mock") as "mock" | "acrcloud" | "audible_magic" | "pex";
        if (provider !== "mock") {
            return json({ error: "External fingerprint providers are not activated." }, 403);
        }

        const supabase = getSupabaseServerClient();
        const mixtape = await supabase
            .from("mixtapes")
            .select("user_id,mixtape_kind,copyright_review_status")
            .eq("id", id)
            .maybeSingle();
        if (mixtape.error || !mixtape.data) return json({ error: "Mixtape not found." }, 404);
        const owner = await requireMixtapeOwner(auth.userId, mixtape.data.user_id);
        if (!owner.ok) return json({ error: owner.error }, owner.status);

        const durationMs = Math.max(1_000, Number(body.durationMs ?? body.duration_ms) || 60_000);
        const windowMs = Math.max(5_000, Number(body.segmentWindowMs ?? body.segment_window_ms) || 10_000);

        const jobInsert = await supabase
            .from("content_fingerprint_jobs")
            .insert({
                content_type: "mixtape",
                content_id: id,
                provider: "mock",
                status: "running",
                segment_window_ms: windowMs,
            })
            .select("*")
            .single();
        if (jobInsert.error || !jobInsert.data) {
            return json({ error: getErrorMessage(jobInsert.error) || "Could not start fingerprint job." }, 500);
        }

        const result = await runFingerprintJob("mock", {
            contentType: "mixtape",
            contentId: id,
            durationMs,
            segmentWindowMs: windowMs,
        });

        const matchRows = result.matches.map((match) => ({
            job_id: jobInsert.data.id,
            provider: "mock",
            vendor_track_id: match.vendorTrackId,
            isrc: match.isrc,
            title: match.title,
            artist_name: match.artistName,
            start_ms: match.startMs,
            end_ms: match.endMs,
            confidence: match.confidence,
        }));
        if (matchRows.length > 0) {
            const matchInsert = await supabase.from("content_identification_matches").insert(matchRows);
            if (matchInsert.error) {
                return json({ error: getErrorMessage(matchInsert.error) }, 500);
            }
        }

        const summary = { ...result.summary, matchCount: matchRows.length };
        const jobUpdate = await supabase
            .from("content_fingerprint_jobs")
            .update({ status: "completed", result_summary: summary })
            .eq("id", jobInsert.data.id)
            .select("*")
            .single();

        const reviewStatus = mixtape.data.mixtape_kind === "dj_continuous" ? "pending" : mixtape.data.copyright_review_status;
        if (mixtape.data.mixtape_kind === "dj_continuous") {
            await supabase.from("mixtapes").update({
                copyright_review_status: reviewStatus || "pending",
            }).eq("id", id);
        }

        const admin = await isAdminUserId(auth.userId);
        return json({
            job: jobUpdate.data || jobInsert.data,
            matches: matchRows,
            adminReviewQueued: admin || mixtape.data.mixtape_kind === "dj_continuous",
        });
    }
    catch (error) {
        return json({ error: getErrorMessage(error) }, 500);
    }
}