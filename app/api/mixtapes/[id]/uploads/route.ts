import { NextResponse } from "next/server";
import { requireMixtapeOwner } from "@/lib/mixtape-access";
import { assertMixtapeDraftUploadAllowed } from "@/lib/mixtape-publish-server";
import { requireMixtapeRequestCreator } from "@/lib/mixtape-route-auth";
import { mapMixtapeTrackRow } from "@/lib/mixtape-types";
import {
    MIXTAPE_BUCKET,
    buildMixtapeContinuousStoragePath,
    buildMixtapeCoverStoragePath,
    buildMixtapeTrackStoragePath,
    validateMixtapeAudioDescriptor,
    validateMixtapeContinuousAudioDescriptor,
    validateMixtapeCoverDescriptor,
    validateMixtapeOwnedContinuousStoragePath,
    validateMixtapeOwnedCoverStoragePath,
    validateMixtapeOwnedTrackStoragePath,
    validateMixtapeTrackPublishRules,
} from "@/lib/mixtape-validation";
import { findExistingMixtapeTrackForUploadIdentity, buildUploadOperationIdentity } from "@/lib/mixtape-upload-idempotency";
import { verifyMixtapeStoredObject } from "@/lib/mixtape-storage-verification";
import { requireCreatorUploadLegalAgreement } from "@/lib/legal-upload-gate";
import { isPostgresUniqueViolation } from "@/lib/upload-metadata-idempotency";
import { getErrorMessage, getSupabaseServerClient, isUuid } from "@/lib/server-supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: Record<string, unknown>, status = 200) {
    return NextResponse.json(body, { status });
}

function cleanText(value: unknown, max: number) {
    return String(value || "").trim().slice(0, max);
}

async function loadOwnedMixtape(mixtapeId: string, userId: string) {
    const supabase = getSupabaseServerClient();
    const result = await supabase.from("mixtapes").select("*").eq("id", mixtapeId).maybeSingle();
    if (result.error || !result.data) return { ok: false as const, status: 404, error: "Mixtape not found." };
    const owner = await requireMixtapeOwner(userId, result.data.user_id);
    if (!owner.ok) return { ok: false as const, status: owner.status, error: owner.error };
    return { ok: true as const, row: result.data as Record<string, unknown> };
}

export async function POST(
    request: Request,
    context: { params: Promise<{ id: string }> },
) {
    try {
        const { id: mixtapeId } = await context.params;
        if (!isUuid(mixtapeId)) return json({ error: "Invalid mixtape id." }, 400);
        const body = await request.json().catch(() => ({})) as Record<string, unknown>;
        const auth = await requireMixtapeRequestCreator(request, body, `/api/mixtapes/${mixtapeId}/uploads`, {
            requireUploadUnlocked: true,
        });
        if (!auth.ok) return json({ error: auth.error }, auth.status);

        const owned = await loadOwnedMixtape(mixtapeId, auth.userId);
        if (!owned.ok) return json({ error: owned.error }, owned.status);
        const draftGate = assertMixtapeDraftUploadAllowed({
            upload_rights_basis: String(owned.row.upload_rights_basis || ""),
        });
        if (!draftGate.ok) return json({ error: draftGate.error }, draftGate.status);

        const action = cleanText(body.action, 40);
        const fileName = cleanText(body.fileName || body.file_name, 300);
        const contentType = cleanText(body.contentType || body.content_type || body.mimeType, 150);
        const fileSize = Number(body.fileSize ?? body.file_size ?? 0);
        const supabase = getSupabaseServerClient();

        if (action === "prepare-track") {
            const descriptor = validateMixtapeAudioDescriptor({ fileName, contentType, fileSize });
            if (!descriptor.ok) return json({ error: descriptor.error }, 400);
            const storagePath = buildMixtapeTrackStoragePath({ userId: auth.userId, mixtapeId, fileName });
            const signed = await supabase.storage.from(MIXTAPE_BUCKET).createSignedUploadUrl(storagePath, { upsert: false });
            if (signed.error || !signed.data?.token) {
                return json({ error: getErrorMessage(signed.error || "Signed mixtape upload unavailable.") }, 500);
            }
            return json({
                bucket: MIXTAPE_BUCKET,
                storagePath: signed.data.path || storagePath,
                token: signed.data.token,
                signedUrl: signed.data.signedUrl || "",
                contentType: descriptor.contentType,
            });
        }

        if (action === "prepare-continuous") {
            const descriptor = validateMixtapeContinuousAudioDescriptor({ fileName, contentType, fileSize });
            if (!descriptor.ok) return json({ error: descriptor.error }, 400);
            const storagePath = buildMixtapeContinuousStoragePath({ userId: auth.userId, mixtapeId, fileName });
            const signed = await supabase.storage.from(MIXTAPE_BUCKET).createSignedUploadUrl(storagePath, { upsert: false });
            if (signed.error || !signed.data?.token) {
                return json({ error: getErrorMessage(signed.error || "Signed continuous upload unavailable.") }, 500);
            }
            return json({
                bucket: MIXTAPE_BUCKET,
                storagePath: signed.data.path || storagePath,
                token: signed.data.token,
                signedUrl: signed.data.signedUrl || "",
                contentType: descriptor.contentType,
            });
        }

        if (action === "prepare-cover") {
            const descriptor = validateMixtapeCoverDescriptor({ fileName, contentType, fileSize });
            if (!descriptor.ok) return json({ error: descriptor.error }, 400);
            const storagePath = buildMixtapeCoverStoragePath({ userId: auth.userId, mixtapeId, fileName });
            const signed = await supabase.storage.from(MIXTAPE_BUCKET).createSignedUploadUrl(storagePath, { upsert: false });
            if (signed.error || !signed.data?.token) {
                return json({ error: getErrorMessage(signed.error || "Signed cover upload unavailable.") }, 500);
            }
            const publicUrl = supabase.storage.from(MIXTAPE_BUCKET).getPublicUrl(storagePath).data.publicUrl;
            return json({
                bucket: MIXTAPE_BUCKET,
                storagePath: signed.data.path || storagePath,
                token: signed.data.token,
                signedUrl: signed.data.signedUrl || "",
                contentType: descriptor.contentType,
                publicUrl,
            });
        }

        const legal = await requireCreatorUploadLegalAgreement(auth.userId);
        if (!legal.ok) return json({ error: legal.error }, legal.status);

        if (action === "save-track") {
            const storagePath = cleanText(body.storagePath || body.storage_path, 700);
            const pathCheck = validateMixtapeOwnedTrackStoragePath(storagePath, auth.userId, mixtapeId);
            if (!pathCheck.ok) return json({ error: pathCheck.error }, 400);
            const identity = buildUploadOperationIdentity(auth.userId, pathCheck.storagePath);
            const title = cleanText(body.title, 160) || fileName.replace(/\.[^.]+$/, "");
            const position = Math.max(1, Number(body.position) || 1);
            const durationSeconds = Number(body.durationSeconds ?? body.duration_seconds);
            const status = cleanText(body.status, 20) || "draft";
            const publishCheck = validateMixtapeTrackPublishRules({ status: status as "draft" | "published", durationSeconds });
            if (!publishCheck.ok) return json({ error: publishCheck.error }, 400);
            const producerCredits = Array.isArray(body.producerCredits) ? body.producerCredits : body.producer_credits;
            const insertRow = {
                mixtape_id: mixtapeId,
                user_id: auth.userId,
                position,
                title,
                description: cleanText(body.description, 4000),
                storage_path: pathCheck.storagePath,
                file_name: fileName,
                file_size: Number.isFinite(fileSize) ? fileSize : null,
                mime_type: contentType,
                duration_seconds: Number.isFinite(durationSeconds) ? durationSeconds : null,
                status,
                producer_credits: Array.isArray(producerCredits) ? producerCredits : [],
            };
            const insert = await supabase.from("mixtape_tracks").insert(insertRow).select("*").single();
            if (insert.error) {
                if (isPostgresUniqueViolation(insert.error)) {
                    const existing = await findExistingMixtapeTrackForUploadIdentity(
                        supabase as unknown as Parameters<typeof findExistingMixtapeTrackForUploadIdentity>[0],
                        identity,
                    );
                    if (existing.ok && existing.existing) {
                        return json({ track: mapMixtapeTrackRow(existing.existing), replay: true });
                    }
                }
                return json({ error: getErrorMessage(insert.error) }, 500);
            }
            return json({ track: mapMixtapeTrackRow(insert.data as Record<string, unknown>) }, 201);
        }

        if (action === "save-continuous") {
            const storagePath = cleanText(body.storagePath || body.storage_path, 700);
            const pathCheck = validateMixtapeOwnedContinuousStoragePath(storagePath, auth.userId, mixtapeId);
            if (!pathCheck.ok) return json({ error: pathCheck.error }, 400);
            const durationSeconds = Number(body.durationSeconds ?? body.duration_seconds);
            const update = await supabase.from("mixtapes").update({
                continuous_storage_path: pathCheck.storagePath,
                continuous_file_name: fileName,
                continuous_mime_type: contentType,
                continuous_file_size: Number.isFinite(fileSize) ? fileSize : null,
                continuous_duration_seconds: Number.isFinite(durationSeconds) ? durationSeconds : null,
            }).eq("id", mixtapeId).select("*").single();
            if (update.error || !update.data) return json({ error: getErrorMessage(update.error) }, 500);
            return json({ mixtape: update.data });
        }

        if (action === "save-cover") {
            const storagePath = cleanText(body.storagePath || body.storage_path, 700);
            const pathCheck = validateMixtapeOwnedCoverStoragePath(storagePath, auth.userId, mixtapeId);
            if (!pathCheck.ok) return json({ error: pathCheck.error }, 400);
            const coverImageUrl = cleanText(body.coverImageUrl || body.cover_image_url || body.publicUrl, 2000);
            const update = await supabase.from("mixtapes").update({
                cover_storage_path: pathCheck.storagePath,
                cover_image_url: coverImageUrl,
            }).eq("id", mixtapeId).select("*").single();
            if (update.error || !update.data) return json({ error: getErrorMessage(update.error) }, 500);
            return json({ mixtape: update.data });
        }

        if (action === "reorder-tracks") {
            const order = Array.isArray(body.trackIds) ? body.trackIds.map(String) : [];
            for (let index = 0; index < order.length; index += 1) {
                const trackId = order[index];
                if (!isUuid(trackId)) continue;
                await supabase.from("mixtape_tracks").update({ position: index + 1 }).eq("id", trackId).eq("mixtape_id", mixtapeId);
            }
            return json({ ok: true });
        }

        if (action === "verify-media") {
            const kind = body.mediaKind === "continuous" ? "continuous" : body.mediaKind === "cover" ? "cover" : "track";
            const storagePath = cleanText(body.storagePath || body.storage_path, 700);
            const verification = await verifyMixtapeStoredObject({
                storagePath,
                fileName,
                contentType,
                expectedFileSize: fileSize,
                kind,
            });
            if (!verification.ok) return json({ error: verification.error }, 400);
            return json({ ok: true, verification });
        }

        if (action === "refresh-signed-url") {
            const storagePath = cleanText(body.storagePath || body.storage_path, 700);
            const kind = String(body.mediaKind || "track");
            const pathCheck = kind === "continuous"
                ? validateMixtapeOwnedContinuousStoragePath(storagePath, auth.userId, mixtapeId)
                : kind === "cover"
                    ? validateMixtapeOwnedCoverStoragePath(storagePath, auth.userId, mixtapeId)
                    : validateMixtapeOwnedTrackStoragePath(storagePath, auth.userId, mixtapeId);
            if (!pathCheck.ok) return json({ error: pathCheck.error }, 400);
            const signed = await supabase.storage.from(MIXTAPE_BUCKET).createSignedUploadUrl(pathCheck.storagePath, { upsert: false });
            if (signed.error || !signed.data?.token) {
                return json({ error: getErrorMessage(signed.error || "Could not refresh signed upload URL.") }, 500);
            }
            return json({
                bucket: MIXTAPE_BUCKET,
                storagePath: signed.data.path || pathCheck.storagePath,
                token: signed.data.token,
                signedUrl: signed.data.signedUrl || "",
            });
        }

        if (action === "delete-track") {
            const trackId = cleanText(body.trackId || body.track_id, 80);
            if (!isUuid(trackId)) return json({ error: "trackId required." }, 400);
            const track = await supabase.from("mixtape_tracks").select("storage_path").eq("id", trackId).eq("mixtape_id", mixtapeId).maybeSingle();
            if (track.error || !track.data) return json({ error: "Track not found." }, 404);
            await supabase.from("mixtape_tracks").delete().eq("id", trackId).eq("mixtape_id", mixtapeId);
            const orphanPath = String(track.data.storage_path || "").trim();
            if (orphanPath) {
                await supabase.storage.from(MIXTAPE_BUCKET).remove([orphanPath]).catch(() => undefined);
            }
            return json({ ok: true });
        }

        return json({ error: "Unsupported mixtape upload action." }, 400);
    }
    catch (error) {
        console.error("[api/mixtapes/:id/uploads] POST failed:", error);
        return json({ error: getErrorMessage(error) }, 500);
    }
}