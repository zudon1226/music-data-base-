import { NextResponse } from "next/server";
import { repairAuthUserMetadata } from "@/lib/sync-auth-user-metadata";
import { safeRandomUUID } from "@/lib/safe-random-uuid";
import { creditsFromLegacyFields } from "@/lib/producer-credits";
import {
    applyLegacyProducerFieldsFromCredits,
    enrichProducerCreditsFromRegistry,
    isProducerCreditsInsertError,
    producerCreditsColumnFallbackBlocked,
    readProducerCreditsBody,
    stripProducerCreditsColumn,
} from "@/lib/producer-credits-server";
import { getSessionTokensFromRecord, requireMatchingUserId, resolveRequestUserId } from "@/lib/request-auth";
import {
    authorizeSaveAccountRoleChange,
    normalizeProducerAccountType,
} from "@/lib/producers-save-account-role-authorize";
import { requireUploadAllowedForUserId, uploadLockJsonBody } from "@/lib/upload-lock-server";
import { resolveTrustedProducerBeatAudioFields } from "@/lib/producer-beat-audio-metadata";
import { getErrorMessage, getSupabaseLibraryClient, getSupabaseServerClient, isPlatformOwnerUserId, isUuid as isRowUuid } from "@/lib/server-supabase";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const PLATFORM_OWNER_EMAIL = "zudon1226@gmail.com";
const SONGS_BUCKET = "songs";
function jsonResponse(body: Record<string, unknown>, status = 200) {
    return NextResponse.json(body, { status });
}
function normalizeLicense(value: unknown) {
    if (value === "Free" || value === "Lease" || value === "Exclusive" || value === "Split percentage") {
        return value;
    }
    return "Lease";
}
function isPlatformOwnerEmail(email: unknown) {
    return String(email || "").trim().toLowerCase() === PLATFORM_OWNER_EMAIL;
}
function isMissingColumnError(error: unknown, columnName: string) {
    const message = getErrorMessage(error).toLowerCase();
    return message.includes(columnName.toLowerCase());
}
function isUuid(value: string) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.trim());
}
function isMissingOptionalTableError(error: unknown, tableName: string) {
    const message = getErrorMessage(error).toLowerCase();
    const code = error && typeof error === "object" ? String((error as Record<string, unknown>).code || "") : "";
    return code === "42P01" || code === "PGRST205" || message.includes(tableName) || message.includes("does not exist") || message.includes("schema cache");
}
async function deleteOptionalSongRows(supabase: ReturnType<typeof getSupabaseServerClient>, tableName: string, songId: string) {
    const { error } = await supabase.from(tableName).delete().eq("song_id", songId);
    if (error && !isMissingOptionalTableError(error, tableName)) {
        throw error;
    }
}
async function deleteOptionalTypedItemRows(supabase: ReturnType<typeof getSupabaseServerClient>, tableName: string, itemId: string, itemType: string) {
    const { error } = await supabase.from(tableName).delete().eq("item_id", itemId).eq("item_type", itemType);
    if (error && !isMissingOptionalTableError(error, tableName)) {
        throw error;
    }
}
export async function GET() {
    try {
        const supabase = getSupabaseLibraryClient();
        const [profilesResult, beatsResult] = await Promise.all([
            supabase
                .from("producer_profiles")
                .select("id,user_id,name,avatar_url,banner_url,bio,tagline,website,followers,following,created_at")
                .order("created_at", { ascending: false }),
            supabase
                .from("producer_beats")
                .select("id,song_id,producer_id,producer_user_id,producer_name,title,category,cover_url,audio_url,storage_path,license,lease_price,exclusive_price,split_percentage,plays,likes,downloads,leases,payouts,created_at")
                .order("created_at", { ascending: false }),
        ]);
        let profilesData = profilesResult.data as Record<string, unknown>[] | null;
        let profilesError = profilesResult.error;
        if (profilesError && isMissingColumnError(profilesError, "website")) {
            const fallback = await supabase
                .from("producer_profiles")
                .select("id,user_id,name,avatar_url,banner_url,bio,tagline,followers,following,created_at")
                .order("created_at", { ascending: false });
            profilesData = fallback.data;
            profilesError = fallback.error;
        }
        let beatsData = beatsResult.data as Record<string, unknown>[] | null;
        let beatsError = beatsResult.error;
        if (beatsError && isMissingColumnError(beatsError, "category")) {
            const fallback = await supabase
                .from("producer_beats")
                .select("id,song_id,producer_id,producer_user_id,producer_name,title,cover_url,audio_url,storage_path,license,lease_price,exclusive_price,split_percentage,plays,likes,downloads,leases,payouts,created_at")
                .order("created_at", { ascending: false });
            beatsData = fallback.data;
            beatsError = fallback.error;
        }
        if (profilesError) {
        }
        if (beatsError) {
        }
        return jsonResponse({
            profiles: profilesData || [],
            beats: beatsData || [],
            profileError: profilesError ? getErrorMessage(profilesError) : "",
            beatsError: beatsError ? getErrorMessage(beatsError) : "",
        });
    }
    catch (error) {
        console.error("[api/producers] server error:", error);
        return jsonResponse({ error: getErrorMessage(error), profiles: [], beats: [] }, 500);
    }
}
export async function POST(request: Request) {
    try {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const action = String(body.action || "").trim();
        const supabase = getSupabaseServerClient();
        if (action === "upsert-profile") {
            const name = String(body.name || "").trim();
            const userId = String(body.userId || "").trim();
            if (!name || !userId) {
                return jsonResponse({ error: "Producer name and user id are required." }, 400);
            }
            const auth = await requireMatchingUserId(request, "/api/producers", userId, getSessionTokensFromRecord(body));
            if (!auth.ok) {
                return jsonResponse({ error: auth.error }, auth.status);
            }
            const row = {
                id: String(body.id || "").trim() || safeRandomUUID(),
                user_id: userId,
                name,
                avatar_url: String(body.avatar || "").trim(),
                banner_url: String(body.banner || "").trim(),
                bio: String(body.bio || "").trim(),
                tagline: String(body.tagline || "").trim(),
                website: String(body.website || "").trim(),
            };
            const initialProfileSave = await supabase
                .from("producer_profiles")
                .upsert(row, { onConflict: "user_id" })
                .select("id,user_id,name,avatar_url,banner_url,bio,tagline,website,followers,following,created_at")
                .single();
            let data = initialProfileSave.data as Record<string, unknown> | null;
            let error = initialProfileSave.error;
            if (error && isMissingColumnError(error, "website")) {
                const fallbackRow = { ...row };
                delete (fallbackRow as Partial<typeof row>).website;
                const fallback = await supabase
                    .from("producer_profiles")
                    .upsert(fallbackRow, { onConflict: "user_id" })
                    .select("id,user_id,name,avatar_url,banner_url,bio,tagline,followers,following,created_at")
                    .single();
                data = fallback.data;
                error = fallback.error;
            }
            if (error) {
                console.error("[api/producers] profile save failed:", error);
                return jsonResponse({ error: getErrorMessage(error) }, 500);
            }
            return jsonResponse({ profile: data });
        }
        if (action === "save-account-role") {
            const userId = String(body.userId || "").trim();
            if (!userId || !isUuid(userId)) {
                return jsonResponse({ error: "User id is required before setting account type." }, 400);
            }
            const auth = await requireMatchingUserId(
                request,
                "/api/producers",
                userId,
                getSessionTokensFromRecord(body),
            );
            if (!auth.ok) {
                return jsonResponse({ error: auth.error }, auth.status);
            }
            const authorization = await authorizeSaveAccountRoleChange(supabase, userId, body.accountType);
            if (!authorization.ok) {
                return jsonResponse(authorization.body, authorization.httpStatus);
            }
            const { accountType, isPlatformOwner } = authorization;
            const displayName = String(body.name || "").trim() || "Producer";
            const skipProducerProfile = isPlatformOwner || body.skipProducerProfile === true;
            let profileWarning = "";
            const profilePayload: Record<string, unknown> = {
                id: userId,
                user_id: userId,
                account_type: accountType,
                updated_at: new Date().toISOString(),
            };
            if (isPlatformOwner) {
                profilePayload.is_admin = true;
            }
            const profileResult = await supabase
                .from("profiles")
                .upsert(profilePayload, { onConflict: "id" })
                .select("id,account_type")
                .maybeSingle();
            if (profileResult.error) {
                profileWarning = getErrorMessage(profileResult.error);
            }
            if (isPlatformOwner) {
                const roleResult = await supabase
                    .from("user_roles")
                    .upsert({
                    user_id: userId,
                    role: "admin",
                    status: "active",
                    updated_at: new Date().toISOString(),
                }, { onConflict: "user_id,role" });
                if (roleResult.error && !profileWarning) {
                    profileWarning = getErrorMessage(roleResult.error);
                }
            }
            let producerProfile: Record<string, unknown> | null = null;
            if (accountType === "producer" && !skipProducerProfile) {
                const row = {
                    id: String(body.producerProfileId || "").trim() || safeRandomUUID(),
                    user_id: userId,
                    name: displayName,
                    avatar_url: String(body.avatar || "").trim(),
                    banner_url: String(body.banner || "").trim(),
                    bio: String(body.bio || "").trim() || `${displayName} is building a producer catalog on Music Data Base.`,
                    tagline: String(body.tagline || "").trim() || "Beat maker and producer",
                };
                const { data, error } = await supabase
                    .from("producer_profiles")
                    .upsert(row, { onConflict: "user_id" })
                    .select("id,user_id,name,avatar_url,banner_url,bio,tagline,followers,following,created_at")
                    .single();
                if (error) {
                    console.error("[api/producers] producer role profile save failed:", error);
                    return jsonResponse({ error: getErrorMessage(error), profileWarning }, 500);
                }
                producerProfile = data;
            }
            const currentUser = await supabase.auth.admin.getUserById(userId);
            const resolvedDisplayName = displayName || currentUser.data.user?.email?.split("@")[0] || "Producer";
            await repairAuthUserMetadata(supabase, userId, {
                displayName: resolvedDisplayName,
                role: accountType,
            });
            return jsonResponse({
                ok: true,
                accountType,
                profile: producerProfile,
                profileWarning,
            });
        }
        if (action === "upsert-beat") {
            const title = String(body.title || "").trim();
            const producerName = String(body.producerName || "").trim();
            const producerUserId = String(body.producerUserId || "").trim();
            const songId = String(body.songId || "").trim();
            if (!title || !producerName || !producerUserId || !songId) {
                return jsonResponse({ error: "Beat title, producer, user id, and song id are required." }, 400);
            }
            const auth = await requireMatchingUserId(request, "/api/producers", producerUserId, getSessionTokensFromRecord(body));
            if (!auth.ok) {
                return jsonResponse({ error: auth.error }, auth.status);
            }
            if (!isRowUuid(songId)) {
                return jsonResponse({ error: "Beat song id must be a real database row id." }, 400);
            }
            const uploadLock = await requireUploadAllowedForUserId(producerUserId);
            if (!uploadLock.ok) {
                return jsonResponse(uploadLock.status === 503 ? uploadLockJsonBody() : { error: uploadLock.error }, uploadLock.status);
            }
            const { data: beatSong, error: beatSongError } = await supabase
                .from("songs")
                .select("id,user_id,storage_path,audio_url")
                .eq("id", songId)
                .maybeSingle();
            if (beatSongError) {
                return jsonResponse({ error: getErrorMessage(beatSongError) }, 500);
            }
            if (!beatSong) {
                return jsonResponse({ error: "Beat song not found." }, 404);
            }
            if (String(beatSong.user_id || "") !== producerUserId) {
                return jsonResponse({ error: "Only the uploader of this song can save its beat metadata." }, 403);
            }
            const producerProfileId = String(body.producerId || "").trim();
            if (producerProfileId) {
                const { data: ownedProfile, error: ownedProfileError } = await supabase
                    .from("producer_profiles")
                    .select("id")
                    .eq("id", producerProfileId)
                    .eq("user_id", producerUserId)
                    .maybeSingle();
                if (ownedProfileError) {
                    return jsonResponse({ error: getErrorMessage(ownedProfileError) }, 500);
                }
                if (!ownedProfile) {
                    return jsonResponse({ error: "Producer profile does not belong to this user." }, 403);
                }
            }
            const { data: existingSongBeat, error: existingSongBeatError } = await supabase
                .from("producer_beats")
                .select("id,producer_user_id")
                .eq("song_id", songId)
                .maybeSingle();
            if (existingSongBeatError) {
                return jsonResponse({ error: getErrorMessage(existingSongBeatError) }, 500);
            }
            if (existingSongBeat && String(existingSongBeat.producer_user_id || "") !== producerUserId) {
                return jsonResponse({ error: "This song's beat belongs to another producer." }, 403);
            }
            const trustedAudio = resolveTrustedProducerBeatAudioFields(
                {
                    id: String(beatSong.id),
                    user_id: beatSong.user_id as string | null,
                    storage_path: beatSong.storage_path as string | null,
                    audio_url: beatSong.audio_url as string | null,
                },
                {
                    storagePath: String(body.storagePath || "").trim(),
                    audioUrl: String(body.audioUrl || "").trim(),
                },
            );
            if (!trustedAudio.ok) {
                return jsonResponse({ error: trustedAudio.error }, 400);
            }
            const row: Record<string, unknown> = {
                id: existingSongBeat?.id ? String(existingSongBeat.id) : (String(body.id || "").trim() || safeRandomUUID()),
                song_id: songId,
                producer_id: producerProfileId || null,
                producer_user_id: producerUserId,
                producer_name: producerName,
                title,
                category: String(body.category || "").trim() || "Beats",
                cover_url: String(body.cover || "").trim(),
                audio_url: trustedAudio.audio_url,
                storage_path: trustedAudio.storage_path,
                license: normalizeLicense(body.license),
                lease_price: Math.max(0, Number(body.leasePrice) || 0),
                exclusive_price: Math.max(0, Number(body.exclusivePrice) || 0),
                split_percentage: Math.max(0, Math.min(100, Number(body.splitPercentage) || 0)),
            };
            const creditsParsed = readProducerCreditsBody(body as Record<string, unknown>);
            if (!creditsParsed.ok) {
                return jsonResponse({ error: creditsParsed.error }, 400);
            }
            let producerCredits = creditsParsed.credits;
            if (producerCredits.length === 0) {
                producerCredits = creditsFromLegacyFields(producerName, producerProfileId);
            }
            if (producerCredits.length > 0) {
                producerCredits = await enrichProducerCreditsFromRegistry(supabase, producerCredits);
                applyLegacyProducerFieldsFromCredits(row, producerCredits);
                row.producer_name = row.producer;
            }
            const saveBeat = async (beatRow: Record<string, unknown>, selectColumns: string) => supabase
                .from("producer_beats")
                .upsert(beatRow, { onConflict: "song_id" })
                .select(selectColumns)
                .single();
            const initialSave = await saveBeat(row, "id,song_id,producer_id,producer_user_id,producer_name,title,category,cover_url,audio_url,storage_path,license,lease_price,exclusive_price,split_percentage,plays,likes,downloads,leases,payouts,created_at");
            let data = initialSave.data;
            let error = initialSave.error;
            if (error && isMissingColumnError(error, "category")) {
                const fallbackRow: Record<string, unknown> = { ...row };
                delete fallbackRow.category;
                const fallback = await saveBeat(fallbackRow, "id,song_id,producer_id,producer_user_id,producer_name,title,cover_url,audio_url,storage_path,license,lease_price,exclusive_price,split_percentage,plays,likes,downloads,leases,payouts,created_at");
                data = fallback.data;
                error = fallback.error;
            }
            if (error && isProducerCreditsInsertError(error)) {
                const blocked = producerCreditsColumnFallbackBlocked(row);
                if (blocked.blocked) {
                    return jsonResponse({ error: blocked.error }, 503);
                }
                const fallbackRow: Record<string, unknown> = { ...row };
                stripProducerCreditsColumn(fallbackRow);
                const fallback = await saveBeat(fallbackRow, "id,song_id,producer_id,producer_user_id,producer_name,title,category,cover_url,audio_url,storage_path,license,lease_price,exclusive_price,split_percentage,plays,likes,downloads,leases,payouts,created_at");
                data = fallback.data;
                error = fallback.error;
            }
            if (error) {
                console.error("[api/producers] beat save failed:", error);
                return jsonResponse({ error: getErrorMessage(error) }, 500);
            }
            return jsonResponse({ beat: data });
        }
        if (action === "update-beat") {
            const id = String(body.id || "").trim();
            if (!id || !isRowUuid(id))
                return jsonResponse({ error: "Beat id is required." }, 400);
            const verified = await resolveRequestUserId(request, getSessionTokensFromRecord(body));
            if (!verified.userId) {
                return jsonResponse({ error: verified.error || "Log in before updating producer beats." }, 401);
            }
            const { data: currentBeat, error: currentBeatError } = await supabase
                .from("producer_beats")
                .select("id,producer_user_id,plays,likes,downloads,leases")
                .eq("id", id)
                .maybeSingle();
            if (currentBeatError) {
                return jsonResponse({ error: getErrorMessage(currentBeatError) }, 500);
            }
            if (!currentBeat) {
                return jsonResponse({ error: "Producer beat not found." }, 404);
            }
            const isBeatProducer = String(currentBeat.producer_user_id || "") === verified.userId;
            const producerOnlyFields = ["category", "license", "leasePrice", "exclusivePrice", "splitPercentage", "payouts"];
            if (!isBeatProducer && producerOnlyFields.some((field) => body[field] !== undefined)) {
                return jsonResponse({ error: "Only the producer who uploaded this beat can change its pricing, license, or payouts." }, 403);
            }
            const updates: Record<string, unknown> = {};
            if (body.category !== undefined)
                updates.category = String(body.category || "").trim() || "Beats";
            if (body.license !== undefined)
                updates.license = normalizeLicense(body.license);
            if (body.leasePrice !== undefined)
                updates.lease_price = Math.max(0, Number(body.leasePrice) || 0);
            if (body.exclusivePrice !== undefined)
                updates.exclusive_price = Math.max(0, Number(body.exclusivePrice) || 0);
            if (body.splitPercentage !== undefined) {
                updates.split_percentage = Math.max(0, Math.min(100, Number(body.splitPercentage) || 0));
            }
            // Engagement counters are open to any signed-in listener, so the client value is ignored and the stored count only advances by one.
            for (const counter of ["plays", "likes", "downloads", "leases"] as const) {
                if (body[counter] !== undefined) {
                    updates[counter] = Math.max(0, Number(currentBeat[counter]) || 0) + 1;
                }
            }
            if (body.payouts !== undefined)
                updates.payouts = Math.max(0, Number(body.payouts) || 0);
            if (Object.keys(updates).length === 0)
                return jsonResponse({ error: "No producer beat updates provided." }, 400);
            const updateBeat = async (beatUpdates: Record<string, unknown>, selectColumns: string) => supabase
                .from("producer_beats")
                .update(beatUpdates)
                .eq("id", id)
                .select(selectColumns)
                .single();
            const initialUpdate = await updateBeat(updates, "id,song_id,producer_id,producer_user_id,producer_name,title,category,cover_url,audio_url,storage_path,license,lease_price,exclusive_price,split_percentage,plays,likes,downloads,leases,payouts,created_at");
            let data = initialUpdate.data;
            let error = initialUpdate.error;
            if (error && isMissingColumnError(error, "category")) {
                const fallbackUpdates: Record<string, unknown> = { ...updates };
                delete fallbackUpdates.category;
                const fallback = await updateBeat(fallbackUpdates, "id,song_id,producer_id,producer_user_id,producer_name,title,cover_url,audio_url,storage_path,license,lease_price,exclusive_price,split_percentage,plays,likes,downloads,leases,payouts,created_at");
                data = fallback.data;
                error = fallback.error;
            }
            if (error) {
                console.error("[api/producers] beat update failed:", error);
                return jsonResponse({ error: getErrorMessage(error) }, 500);
            }
            return jsonResponse({ beat: data });
        }
        if (action === "delete-beat") {
            const id = String(body.id || "").trim();
            const userId = String(body.userId || body.user_id || "").trim();
            if (!id || !isUuid(id))
                return jsonResponse({ error: "Beat id is required." }, 400);
            if (!userId || !isUuid(userId))
                return jsonResponse({ error: "Log in before deleting producer beats." }, 401);
            const auth = await requireMatchingUserId(request, "/api/producers", userId, getSessionTokensFromRecord(body));
            if (!auth.ok) {
                return jsonResponse({ error: auth.error }, auth.status);
            }
            const isOwnerAdmin = await isPlatformOwnerUserId(userId);
            const { data: beat, error: readError } = await supabase
                .from("producer_beats")
                .select("id,song_id,producer_user_id,storage_path")
                .eq("id", id)
                .maybeSingle();
            if (readError) {
                console.error("[api/producers] beat delete lookup failed:", readError);
                return jsonResponse({ error: getErrorMessage(readError) }, 500);
            }
            if (!beat)
                return jsonResponse({ ok: true, alreadyDeleted: true });
            if (!isOwnerAdmin && String(beat.producer_user_id || "") !== userId) {
                return jsonResponse({ error: "Only the producer who uploaded this beat can delete it." }, 403);
            }
            const songId = String(beat.song_id || "").trim();
            const storagePath = String(beat.storage_path || "").trim();
            const { error } = await supabase.from("producer_beats").delete().eq("id", id);
            if (error) {
                console.error("[api/producers] beat delete failed:", error);
                return jsonResponse({ error: getErrorMessage(error) }, 500);
            }
            if (songId && isUuid(songId)) {
                try {
                    await Promise.all([
                        ...["song_likes", "favorites", "likes", "playlist_songs", "recent_plays", "library_saves", "queue", "streams"].map((tableName) => deleteOptionalSongRows(supabase, tableName, songId)),
                        deleteOptionalTypedItemRows(supabase, "library_saves", songId, "song"),
                        deleteOptionalTypedItemRows(supabase, "playlist_items", songId, "song"),
                        deleteOptionalTypedItemRows(supabase, "recent_plays", songId, "song"),
                        deleteOptionalTypedItemRows(supabase, "comments", songId, "song"),
                        deleteOptionalTypedItemRows(supabase, "moderation_reports", songId, "song"),
                    ]);
                }
                catch (relatedDeleteError) {
                    console.error("[api/producers] linked beat song cleanup failed:", relatedDeleteError);
                    return jsonResponse({ error: getErrorMessage(relatedDeleteError) }, 500);
                }
                const { error: songDeleteError } = await supabase.from("songs").delete().eq("id", songId);
                if (songDeleteError) {
                    console.error("[api/producers] linked beat song delete failed:", songDeleteError);
                    return jsonResponse({ error: getErrorMessage(songDeleteError) }, 500);
                }
            }
            if (storagePath) {
                const { error: storageError } = await supabase.storage.from(SONGS_BUCKET).remove([storagePath]);
                if (storageError) {
                }
            }
            return jsonResponse({ ok: true });
        }
        return jsonResponse({ error: "Unknown producer action." }, 400);
    }
    catch (error) {
        console.error("[api/producers] post server error:", error);
        return jsonResponse({ error: getErrorMessage(error) }, 500);
    }
}
