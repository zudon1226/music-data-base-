import { Buffer } from "node:buffer";
import { NextResponse } from "next/server";
import { ACCESS_TOKEN_BODY_KEYS, getBearerToken, getSessionTokensFromRecord, REFRESH_TOKEN_BODY_KEYS, requireBearerOnlyMatchingUserId } from "@/lib/request-auth";
import { requireCreatorUploadLegalAgreement } from "@/lib/legal-upload-gate";
import { requireVideoUploadAccess } from "@/lib/resolved-account-role";
import { canUserUpload, UPLOAD_LOCK_MESSAGE, areUploadsLocked, UPLOAD_LOCK_OWNER_EMAIL } from "@/lib/upload-lock";
import { safeRandomUUID } from "@/lib/safe-random-uuid";
import { getErrorMessage as sharedGetErrorMessage, getSupabaseLibraryClient, getSupabaseServerClient } from "@/lib/server-supabase";
import {
    describeSupabaseApiKey,
    readSupabaseLibraryApiKey,
    readSupabaseLibraryKeySource,
} from "@/lib/supabase-config";
import {
    buildCompatibleVideoPublishMetadata,
    inspectVideoBytesForUploadCompatibility,
    VIDEO_UPLOAD_INCOMPATIBLE_USER_MESSAGE,
} from "@/lib/video-upload-compatibility";
import {
    buildUploadOperationIdentity,
    findExistingVideoMetadataForUploadIdentity,
    isPostgresUniqueViolation,
    resolveOwnedMetadataIdempotentReplay,
} from "@/lib/upload-metadata-idempotency";
import { validateUserOwnedStoragePath } from "@/lib/upload-storage-path-guard";
import { creditsFromLegacyFields } from "@/lib/producer-credits";
import {
    applyLegacyProducerFieldsFromCredits,
    enrichProducerCreditsFromRegistry,
    producerCreditsColumnFallbackBlocked,
    readProducerCreditsBody,
} from "@/lib/producer-credits-server";
import { buildPersistedVideoUrlForUpload } from "@/lib/supabase-storage-upload";
import {
    isPermanentPublicVideoStorageUrl,
    isPrivateVideosBucketPlaybackRequired,
    persistedVideoUrlForPrivateBucket,
} from "@/lib/video-private-bucket-policy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const VIDEOS_BUCKET = "videos";

function jsonResponse(body: Record<string, unknown>, status = 200) {
    return NextResponse.json(body, { status });
}

function getErrorMessage(error: unknown) {
    if (error instanceof Error)
        return error.message;
    if (typeof error === "string")
        return error;
    if (error && typeof error === "object") {
        const record = error as Record<string, unknown>;
        const message = ["message", "error", "code", "details", "hint", "status", "statusCode"]
            .map((key) => record[key])
            .filter((value): value is string | number => typeof value === "string" || typeof value === "number")
            .map(String)
            .join(" ");
        return message || JSON.stringify(record);
    }
    return "Unknown server error";
}

function getErrorDetails(error: unknown) {
    if (!error || typeof error !== "object")
        return error;
    const record = error as Record<string, unknown>;
    const details: Record<string, unknown> = {};
    for (const key of Object.getOwnPropertyNames(error)) {
        details[key] = record[key];
    }
    for (const key of ["message", "error", "name", "status", "statusCode", "code", "details", "hint"]) {
        if (record[key] !== undefined) {
            details[key] = record[key];
        }
    }
    return details;
}

function describeServiceRoleEnv() {
    const raw = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim().replace(/^["']|["']$/g, "");
    const placeholder = !raw || raw === "your_service_role_key_here";
    const serviceRoleMeta = describeSupabaseApiKey(raw);
    const libraryKeySource = readSupabaseLibraryKeySource();
    return {
        configured: !placeholder,
        keyShape: serviceRoleMeta.keyFormat,
        keyLength: raw.length,
        role: serviceRoleMeta.role,
        projectRef: serviceRoleMeta.projectRef,
        libraryKeySource: libraryKeySource.keySource,
        libraryKeyRole: libraryKeySource.role,
        libraryKeyProjectRef: libraryKeySource.projectRef,
    };
}

function getStorageSupabaseClient(request?: Request) {
    const serviceRoleEnv = describeServiceRoleEnv();
    const authorization = request?.headers.get("authorization") || "";
    const authorizationLength = authorization.length;
    const resolvedKeySource = readSupabaseLibraryKeySource();
    const serviceRoleRaw = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim().replace(/^["']|["']$/g, "");

    try {
        const client = getSupabaseServerClient();
        const keyMeta = describeSupabaseApiKey(serviceRoleRaw);
        console.log("[api/video-upload] STORAGE KEY RESOLVED", {
            keySource: "SUPABASE_SERVICE_ROLE_KEY",
            decodedRole: keyMeta.role,
            decodedRef: keyMeta.projectRef,
            libraryKeySource: resolvedKeySource.keySource,
            libraryKeyRole: resolvedKeySource.role,
            libraryKeyProjectRef: resolvedKeySource.projectRef,
            authorizationLength,
            serviceRoleEnv,
        });
        return {
            client,
            keySource: "SUPABASE_SERVICE_ROLE_KEY",
            keyMeta,
            libraryKeySource: resolvedKeySource,
            serviceRoleEnv,
            authorizationLength,
        };
    }
    catch (serviceRoleError) {
        const libraryKey = readSupabaseLibraryApiKey();
        const keyMeta = describeSupabaseApiKey(libraryKey);
        console.warn("[api/video-upload] Service role client unavailable, using library client:", getErrorMessage(serviceRoleError));
        console.log("[api/video-upload] STORAGE KEY FALLBACK", {
            keySource: resolvedKeySource.keySource,
            decodedRole: keyMeta.role,
            decodedRef: keyMeta.projectRef,
            libraryKeyRole: resolvedKeySource.role,
            libraryKeyProjectRef: resolvedKeySource.projectRef,
            authorizationLength,
            serviceRoleError: getErrorMessage(serviceRoleError),
            serviceRoleEnv,
        });
        return {
            client: getSupabaseLibraryClient(),
            keySource: resolvedKeySource.keySource,
            keyMeta,
            libraryKeySource: resolvedKeySource,
            serviceRoleEnv,
            serviceRoleError: getErrorMessage(serviceRoleError),
            authorizationLength,
        };
    }
}

type AuthSuccess = {
    ok: true;
    userId: string;
    email: string;
};

type AuthFailure = {
    ok: false;
    status: number;
    error: string;
    stage: string;
    step: string;
    details: Record<string, unknown>;
};

function uploadAuthFailure(
    status: number,
    error: string,
    stage: string,
    step: string,
    details: Record<string, unknown> = {},
): AuthFailure {
    return {
        ok: false,
        status,
        error,
        stage,
        step,
        details,
    };
}

function decodeEmailFromAccessToken(accessToken: string) {
    if (!accessToken) {
        return "";
    }
    try {
        const payloadPart = accessToken.split(".")[1];
        if (!payloadPart) {
            return "";
        }
        const normalized = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
        const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
        const payload = JSON.parse(Buffer.from(padded, "base64").toString("utf8")) as { email?: string };
        return String(payload.email || "").trim();
    }
    catch {
        return "";
    }
}

async function lookupUploadUserEmail(userId: string, accessToken: string) {
    for (const getClient of [getSupabaseServerClient, getSupabaseLibraryClient]) {
        try {
            const { data } = await getClient().auth.admin.getUserById(userId);
            const email = String(data.user?.email || "").trim();
            if (email) {
                return email;
            }
        }
        catch {
            // Try the next client.
        }
    }
    return decodeEmailFromAccessToken(accessToken);
}

async function requireAuthenticatedUploadUser(
    request: Request,
    claimedUserIds: string[],
    _sessionTokens: { refreshToken?: string; accessToken?: string },
    stage: string,
): Promise<AuthSuccess | AuthFailure> {
    const claimedUserId = claimedUserIds.find((id) => id?.trim())?.trim() || "";
    if (!claimedUserId) {
        return uploadAuthFailure(401, "Missing user id.", stage, "missing-user-id");
    }

    const auth = await requireBearerOnlyMatchingUserId(request, "/api/video-upload", claimedUserId);
    if (!auth.ok) {
        return uploadAuthFailure(auth.status, auth.error, stage, "session-auth-failed", { claimedUserId });
    }

    const accessToken = getBearerToken(request);
    const email = await lookupUploadUserEmail(auth.userId, accessToken);
    const creatorAccess = await requireVideoUploadAccess(auth.userId, email);
    if (!creatorAccess.ok) {
        return uploadAuthFailure(creatorAccess.status, creatorAccess.error, stage, "creator-role-required", {
            claimedUserId,
            primaryRole: creatorAccess.capabilities.primaryRole,
        });
    }
    const legalAgreement = await requireCreatorUploadLegalAgreement(auth.userId);
    if (!legalAgreement.ok) {
        return uploadAuthFailure(legalAgreement.status, legalAgreement.error, stage, "creator-upload-agreement-required", {
            claimedUserId,
        });
    }
    return { ok: true, userId: auth.userId, email };
}

function getSessionTokensFromFormData(formData: FormData) {
    const readField = (keys: readonly string[]) => keys
        .map((key) => String(formData.get(key) || "").trim())
        .find(Boolean) || "";
    return {
        refreshToken: readField(REFRESH_TOKEN_BODY_KEYS),
        accessToken: readField(ACCESS_TOKEN_BODY_KEYS),
    };
}

function getUploadLockFailure(email: string) {
    const normalizedEmail = String(email || "").trim().toLowerCase();
    const ownerAllowed = normalizedEmail === UPLOAD_LOCK_OWNER_EMAIL.toLowerCase() || canUserUpload(email);
    if (areUploadsLocked() && !ownerAllowed) {
        return uploadAuthFailure(503, UPLOAD_LOCK_MESSAGE, "upload-lock", "uploads-locked", {
            email: normalizedEmail || null,
            uploadsLocked: true,
        });
    }
    return null;
}

function uploadAuthJsonResponse(auth: AuthFailure, extra: Record<string, unknown> = {}) {
    return jsonResponse({
        error: auth.error,
        stage: auth.stage,
        step: auth.step,
        details: auth.details,
        ...extra,
    }, auth.status);
}

function getRecordString(record: Record<string, unknown>, keys: string[], fallback = "") {
    for (const key of keys) {
        const value = record[key];
        if (typeof value === "string" && value.trim()) {
            return value.trim();
        }
        if (typeof value === "number" && Number.isFinite(value)) {
            return String(value);
        }
    }
    return fallback;
}

function getNullableRecordString(record: Record<string, unknown>, keys: string[]) {
    const value = getRecordString(record, keys);
    if (!value || value === "null" || value === "undefined") {
        return null;
    }
    return value;
}

function getRecordNumber(record: Record<string, unknown>, keys: string[]) {
    for (const key of keys) {
        const value = record[key];
        if (typeof value === "number" && Number.isFinite(value)) {
            return value;
        }
        if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
            return Number(value);
        }
    }
    return null;
}

function isUuid(value: string) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function getNullableUuid(value: string | null) {
    const cleanValue = String(value || "").trim();
    return cleanValue && isUuid(cleanValue) ? cleanValue : null;
}

function getFormFile(value: FormDataEntryValue | null) {
    if (value &&
        typeof value === "object" &&
        "arrayBuffer" in value &&
        typeof value.arrayBuffer === "function" &&
        "size" in value &&
        typeof value.size === "number") {
        return value as File;
    }
    return null;
}

function getVideoContentType(file: File, fallback = "video/mp4") {
    const browserType = file.type.trim().toLowerCase();
    if (browserType && browserType.startsWith("video/")) {
        return browserType;
    }
    const extension = file.name.split(".").pop()?.toLowerCase() || "mp4";
    if (extension === "mov")
        return "video/quicktime";
    if (extension === "webm")
        return "video/webm";
    if (extension === "m4v")
        return "video/x-m4v";
    return fallback;
}

function getPersistedVideoUrlForUpload(_supabase: ReturnType<typeof getSupabaseLibraryClient>, storagePath: string) {
    return buildPersistedVideoUrlForUpload(storagePath);
}

async function probePublicVideoUrl(publicUrl: string) {
    let response = await fetch(publicUrl, { method: "HEAD", cache: "no-store" });
    if (response.status === 405 || response.status === 403) {
        response = await fetch(publicUrl, {
            method: "GET",
            cache: "no-store",
            headers: { Range: "bytes=0-0" },
        });
    }
    return {
        ok: response.ok,
        status: response.status,
        contentType: response.headers.get("content-type") || "",
        contentLength: response.headers.get("content-length") || "",
    };
}

async function verifyUploadedVideoObject(supabase: ReturnType<typeof getSupabaseLibraryClient>, storagePath: string, publicUrl: string) {
    const download = await supabase.storage.from(VIDEOS_BUCKET).download(storagePath);
    if (download.error) {
        throw new Error(`Uploaded video object could not be read from storage: ${getErrorMessage(download.error)}`);
    }
    if (!download.data || download.data.size <= 0) {
        throw new Error("Uploaded video object is empty in storage.");
    }

    const probe = await probePublicVideoUrl(publicUrl);
    if (probe.ok && probe.status === 200) {
        if (!probe.contentType.toLowerCase().startsWith("video/")) {
            throw new Error(`Uploaded video public URL returned unexpected content-type: ${probe.contentType || "none"}`);
        }
        return { ...probe, accessMode: "public" as const };
    }

    // Staging videos bucket may be private; do not require anonymous public HEAD when service download succeeded.
    const blobType = (download.data.type || "").toLowerCase();
    if (blobType && !blobType.startsWith("video/") && blobType !== "application/octet-stream") {
        throw new Error(`Uploaded video object has unexpected storage content-type: ${blobType || "none"}`);
    }
    return {
        ok: true,
        status: probe.status,
        contentType: blobType || "video/mp4",
        contentLength: String(download.data.size),
        accessMode: "private_bucket" as const,
    };
}

async function cleanupUploadedVideoObject(supabase: ReturnType<typeof getSupabaseLibraryClient>, storagePath: string) {
    if (!storagePath)
        return null;
    const { error } = await supabase.storage.from(VIDEOS_BUCKET).remove([storagePath]);
    return error ? getErrorMessage(error) : null;
}

function sanitizePrepareHttpStatus(status: number): 200 | 400 | 401 | 403 | 500 | 503 {
    if (status === 200 || status === 400 || status === 401 || status === 403 || status === 500 || status === 503) {
        return status;
    }
    return 500;
}

function prepareStorageUploadResponse(status: number, body: Record<string, unknown>) {
    return NextResponse.json(body, { status: sanitizePrepareHttpStatus(status) });
}

function buildPreparePayload(
    request: Request,
    storagePath: string,
    fields: {
        ok: boolean;
        step: string;
        error: string;
        userId?: string;
        signedUrlCreated?: boolean;
        supabaseError?: unknown;
        token?: string;
        signedUrl?: string;
        keySource?: string;
        decodedRole?: string | null;
        decodedRef?: string | null;
    },
) {
    const authorization = request.headers.get("authorization") || "";
    return {
        ok: fields.ok,
        mode: "prepare-storage-upload",
        step: fields.step,
        error: fields.error,
        hasAuthorization: Boolean(authorization),
        authorizationLength: authorization.length,
        userId: fields.userId || "",
        storagePath,
        bucket: VIDEOS_BUCKET,
        signedUrlCreated: Boolean(fields.signedUrlCreated),
        supabaseError: fields.supabaseError ?? null,
        ...(fields.keySource ? { keySource: fields.keySource } : {}),
        ...(fields.decodedRole !== undefined ? { decodedRole: fields.decodedRole } : {}),
        ...(fields.decodedRef !== undefined ? { decodedRef: fields.decodedRef } : {}),
        ...(fields.token ? { token: fields.token } : {}),
        ...(fields.signedUrl ? { signedUrl: fields.signedUrl } : {}),
    };
}

async function handlePrepareStorageUpload(request: Request, body: Record<string, unknown>) {
    const storagePath = getRecordString(body, ["storagePath", "storage_path"]);

    try {
        console.log("[api/video-upload] PREPARE", buildPreparePayload(request, storagePath, {
            ok: false,
            step: "start",
            error: "",
        }));

        if (!storagePath) {
            const payload = buildPreparePayload(request, storagePath, {
                ok: false,
                step: "validate-storage-path",
                error: "storagePath is required.",
            });
            console.log("[api/video-upload] PREPARE FAILED", payload);
            return prepareStorageUploadResponse(400, payload);
        }

        const claimedUserId = getRecordString(body, ["sessionUserId", "session_user_id", "userId", "user_id"]);
        const sessionTokens = getSessionTokensFromRecord(body);
        const auth = await requireAuthenticatedUploadUser(request, [claimedUserId], sessionTokens, "prepare-storage-upload");
        if (!auth.ok) {
            const payload = {
                ...buildPreparePayload(request, storagePath, {
                    ok: false,
                    step: auth.step,
                    error: auth.error,
                    supabaseError: { stage: auth.stage, ...auth.details },
                }),
                stage: auth.stage,
            };
            console.log("[api/video-upload] PREPARE FAILED", payload);
            return prepareStorageUploadResponse(auth.status, payload);
        }

        const uploadLock = getUploadLockFailure(auth.email);
        if (uploadLock) {
            const payload = {
                ...buildPreparePayload(request, storagePath, {
                    ok: false,
                    step: uploadLock.step,
                    error: uploadLock.error,
                }),
                stage: uploadLock.stage,
            };
            console.log("[api/video-upload] PREPARE BLOCKED", payload);
            return prepareStorageUploadResponse(uploadLock.status, payload);
        }

        const authUserId = auth.userId;

        const folderCheck = validateUserOwnedStoragePath(storagePath, authUserId);
        if (!folderCheck.ok) {
            const payload = buildPreparePayload(request, storagePath, {
                ok: false,
                step: "validate-storage-folder",
                error: folderCheck.error,
                userId: authUserId,
            });
            console.log("[api/video-upload] PREPARE FAILED", payload);
            return prepareStorageUploadResponse(403, payload);
        }
        const validatedStoragePath = folderCheck.storagePath;

        const {
            client: storageClient,
            keySource,
            keyMeta,
            serviceRoleError,
            authorizationLength,
        } = getStorageSupabaseClient(request);
        console.log("[api/video-upload] PREPARE createSignedUploadUrl", {
            userId: authUserId,
            storagePath,
            bucket: VIDEOS_BUCKET,
            keySource,
            decodedRole: keyMeta.role,
            decodedRef: keyMeta.projectRef,
            authorizationLength,
            serviceRoleError: serviceRoleError || null,
        });

        const signedUpload = await storageClient.storage.from(VIDEOS_BUCKET).createSignedUploadUrl(validatedStoragePath, {
            upsert: false,
        });

        const signedUrlCreated = Boolean(signedUpload.data?.token && signedUpload.data?.signedUrl);
        if (signedUpload.error || !signedUpload.data?.token) {
            const exactError = signedUpload.error
                ? getErrorMessage(signedUpload.error)
                : `createSignedUploadUrl returned no token. data=${JSON.stringify(signedUpload.data ?? null)}`;
            const payload = buildPreparePayload(request, validatedStoragePath, {
                ok: false,
                step: "createSignedUploadUrl",
                error: exactError,
                userId: authUserId,
                signedUrlCreated,
                keySource,
                decodedRole: keyMeta.role,
                decodedRef: keyMeta.projectRef,
                supabaseError: signedUpload.error ? getErrorDetails(signedUpload.error) : signedUpload.data ?? null,
            });
            console.log("[api/video-upload] PREPARE FAILED", payload);
            return prepareStorageUploadResponse(500, payload);
        }

        const payload = buildPreparePayload(request, storagePath, {
            ok: true,
            step: "createSignedUploadUrl",
            error: "",
            userId: authUserId,
            signedUrlCreated: true,
            keySource,
            decodedRole: keyMeta.role,
            decodedRef: keyMeta.projectRef,
            supabaseError: null,
            token: signedUpload.data.token,
            signedUrl: signedUpload.data.signedUrl || "",
        });
        console.log("[api/video-upload] PREPARE OK", payload);
        return prepareStorageUploadResponse(200, payload);
    }
    catch (error) {
        const payload = buildPreparePayload(request, storagePath, {
            ok: false,
            step: "unhandled-exception",
            error: getErrorMessage(error),
            supabaseError: getErrorDetails(error),
        });
        console.error("[api/video-upload] PREPARE EXCEPTION", payload);
        return prepareStorageUploadResponse(500, payload);
    }
}

async function createSignedUploadUrlForUser(storagePath: string, authUserId: string) {
    const folderCheck = validateUserOwnedStoragePath(storagePath, authUserId);
    if (!folderCheck.ok) {
        return {
            ok: false as const,
            status: 403,
            error: folderCheck.error,
            details: { storagePath, authUserId, bucket: VIDEOS_BUCKET },
        };
    }
    const validatedStoragePath = folderCheck.storagePath;

    const { client: storageClient, keySource, serviceRoleEnv, serviceRoleError } = getStorageSupabaseClient();

    console.log("[api/video-upload] SIGNED URL REQUEST", {
        bucket: VIDEOS_BUCKET,
        storagePath: validatedStoragePath,
        authUserId,
        keySource,
        serviceRoleEnv,
        serviceRoleError: serviceRoleError || null,
    });

    const signedUpload = await storageClient.storage.from(VIDEOS_BUCKET).createSignedUploadUrl(validatedStoragePath, {
        upsert: false,
    });

    console.log("[api/video-upload] SIGNED URL RESPONSE", {
        bucket: VIDEOS_BUCKET,
        storagePath: validatedStoragePath,
        hasToken: Boolean(signedUpload.data?.token),
        signedUrl: signedUpload.data?.signedUrl || "",
        supabaseError: signedUpload.error ? getErrorDetails(signedUpload.error) : null,
    });

    if (signedUpload.error || !signedUpload.data?.token) {
        return {
            ok: false as const,
            status: 500,
            error: getErrorMessage(signedUpload.error || "Supabase did not return a signed upload token."),
            details: {
                bucket: VIDEOS_BUCKET,
                storagePath,
                authUserId,
                keySource,
                serviceRoleEnv,
                supabaseError: getErrorDetails(signedUpload.error),
                useDirectUpload: true,
            },
        };
    }

    return {
        ok: true as const,
        storagePath: signedUpload.data.path || validatedStoragePath,
        token: signedUpload.data.token,
        signedUrl: signedUpload.data.signedUrl || "",
        keySource,
        serviceRoleEnv,
    };
}

async function directStorageUpload(request: Request, file: File, storagePath: string, contentType: string, authUserId: string) {
    const folderCheck = validateUserOwnedStoragePath(storagePath, authUserId);
    if (!folderCheck.ok) {
        return jsonResponse({
            error: folderCheck.error,
            details: { storagePath, authUserId, bucket: VIDEOS_BUCKET },
        }, 403);
    }
    const validatedStoragePath = folderCheck.storagePath;

    const { client: storageClient, keySource, serviceRoleEnv, serviceRoleError } = getStorageSupabaseClient();
    const buffer = Buffer.from(await file.arrayBuffer());

    console.log("[api/video-upload] DIRECT STORAGE UPLOAD", {
        bucket: VIDEOS_BUCKET,
        storagePath,
        authUserId,
        fileSize: file.size,
        contentType,
        keySource,
        serviceRoleEnv,
        serviceRoleError: serviceRoleError || null,
    });

    const uploadResult = await storageClient.storage.from(VIDEOS_BUCKET).upload(validatedStoragePath, buffer, {
        cacheControl: "3600",
        contentType,
        upsert: false,
    });

    console.log("[api/video-upload] DIRECT STORAGE UPLOAD RESPONSE", {
        bucket: VIDEOS_BUCKET,
        storagePath: validatedStoragePath,
        uploadData: uploadResult.data,
        supabaseError: uploadResult.error ? getErrorDetails(uploadResult.error) : null,
    });

    if (uploadResult.error) {
        return jsonResponse({
            error: `Direct storage upload failed: ${getErrorMessage(uploadResult.error)}`,
            details: {
                bucket: VIDEOS_BUCKET,
                storagePath,
                authUserId,
                keySource,
                serviceRoleEnv,
                supabaseError: getErrorDetails(uploadResult.error),
            },
            uploadMethod: "direct",
        }, 500);
    }

    const publicUrl = getPersistedVideoUrlForUpload(storageClient, validatedStoragePath);
    if (!isPrivateVideosBucketPlaybackRequired() && !publicUrl) {
        return jsonResponse({
            error: "Direct storage upload succeeded but Supabase did not return a public URL.",
            details: { bucket: VIDEOS_BUCKET, storagePath: validatedStoragePath },
            uploadMethod: "direct",
        }, 500);
    }

    return jsonResponse({
        ok: true,
        uploadMethod: "direct",
        storagePath: uploadResult.data?.path || validatedStoragePath,
        publicUrl,
        bucket: VIDEOS_BUCKET,
        fileName: file.name,
        fileSize: file.size,
        contentType,
        keySource,
        serviceRoleEnv,
    });
}

const OPTIONAL_VIDEO_INSERT_COLUMNS = [
    "description",
    "artist_name",
    "artist_id",
    "producer",
    "producer_name",
    "producer_id",
    "producer_profile_id",
    "album_id",
    "category",
    "cover_url",
    "thumbnail_url",
    "file_name",
    "file_size",
    "video_codec",
    "audio_codec",
    "mobile_compatible",
    "mime_type",
    "container",
    "compatibility_status",
    "compatibility_reason",
    "views",
    "likes",
    "created_at",
    "producer_credits",
];

const VIDEO_INSERT_SELECT_COLUMNS = [
    "id",
    "user_id",
    "artist_id",
    "title",
    "description",
    "artist_name",
    "producer",
    "producer_name",
    "producer_id",
    "producer_profile_id",
    "album_id",
    "category",
    "video_url",
    "cover_url",
    "thumbnail_url",
    "storage_path",
    "file_name",
    "file_size",
    "video_codec",
    "audio_codec",
    "mobile_compatible",
    "views",
    "likes",
    "created_at",
].join(",");

function getMissingInsertColumnsFromError(error: unknown, row: Record<string, unknown>) {
    const message = getErrorMessage(error).toLowerCase();
    const explicitMissingColumn = message.match(/'([a-z0-9_]+)' column/)?.[1] || message.match(/column ([a-z0-9_]+)/)?.[1] || "";
    return [
        ...OPTIONAL_VIDEO_INSERT_COLUMNS.filter((column) => message.includes(column.toLowerCase()) && column in row),
        ...(explicitMissingColumn && explicitMissingColumn in row ? [explicitMissingColumn] : []),
    ];
}

async function resolveOptionalVideoForeignKeys(
    supabase: ReturnType<typeof getSupabaseLibraryClient>,
    row: Record<string, unknown>,
) {
    const nextRow = { ...row };
    const producerId = typeof nextRow.producer_id === "string" ? nextRow.producer_id : null;
    if (producerId) {
        const producerLookup = await supabase.from("producer_profiles").select("id").eq("id", producerId).maybeSingle();
        if (!producerLookup.data?.id) {
            nextRow.producer_id = null;
            if (nextRow.producer_profile_id === producerId) {
                nextRow.producer_profile_id = null;
            }
        }
    }
    const producerProfileId = typeof nextRow.producer_profile_id === "string" ? nextRow.producer_profile_id : null;
    if (producerProfileId && producerProfileId !== producerId) {
        const profileLookup = await supabase.from("producer_profiles").select("id").eq("id", producerProfileId).maybeSingle();
        if (!profileLookup.data?.id) {
            nextRow.producer_profile_id = null;
        }
    }
    const albumId = typeof nextRow.album_id === "string" ? nextRow.album_id : null;
    if (albumId) {
        const albumLookup = await supabase.from("albums").select("id").eq("id", albumId).maybeSingle();
        if (!albumLookup.data?.id) {
            nextRow.album_id = null;
        }
    }
    return nextRow;
}

async function insertVideoRowWithFallback(supabase: ReturnType<typeof getSupabaseLibraryClient>, videoRow: Record<string, unknown>) {
    let nextRow = await resolveOptionalVideoForeignKeys(supabase, videoRow);
    let lastError: unknown = null;
    const minimalRow = {
        id: videoRow.id,
        user_id: videoRow.user_id,
        title: videoRow.title,
        video_url: videoRow.video_url,
        storage_path: videoRow.storage_path,
        created_at: videoRow.created_at,
    };
    for (let attempt = 0; attempt < 12; attempt += 1) {
        const insertColumns = Object.keys(nextRow).join(",");
        const result = await supabase.from("videos").insert(nextRow).select(insertColumns || VIDEO_INSERT_SELECT_COLUMNS).single();
        if (!result.error && result.data) {
            return result;
        }
        const insertResult = result as { data?: unknown; error?: unknown };
        if (!insertResult.error && !insertResult.data && typeof nextRow.id === "string") {
            const readBack = await supabase.from("videos").select(VIDEO_INSERT_SELECT_COLUMNS).eq("id", nextRow.id).maybeSingle();
            if (!readBack.error && readBack.data) {
                return readBack;
            }
            lastError = readBack.error || "Supabase accepted the insert but returned no row.";
            return { data: null, error: lastError };
        }
        lastError = result.error || "Supabase inserted no video row.";
        if (isPostgresUniqueViolation(lastError)) {
            return result;
        }
        console.error("[api/video-upload] videos insert attempt failed:", {
            attempt: attempt + 1,
            error: getErrorDetails(lastError),
            insertPayload: nextRow,
        });
        const missingColumns = getMissingInsertColumnsFromError(lastError, nextRow);
        if (missingColumns.length === 0) {
            if (Object.keys(nextRow).length === Object.keys(minimalRow).length) {
                return result;
            }
            nextRow = { ...minimalRow };
            continue;
        }
        nextRow = { ...nextRow };
        if (missingColumns.includes("producer_credits")) {
            const blocked = producerCreditsColumnFallbackBlocked(nextRow);
            if (blocked.blocked) {
                return { data: null, error: { message: blocked.error } };
            }
        }
        for (const column of missingColumns) {
            delete nextRow[column];
        }
    }
    return { data: null, error: lastError };
}

function assertSavedVideoRow(video: Record<string, unknown>, storagePath: string, publicUrl: string) {
    const savedId = String(video.id || "");
    const savedStoragePath = String(video.storage_path || "");
    const savedVideoUrl = String(video.video_url || "");
    if (!isUuid(savedId)) {
        throw new Error("Saved video row does not have a real UUID id.");
    }
    if (savedStoragePath !== storagePath) {
        throw new Error("Saved video row storage_path does not match the uploaded file path.");
    }
    if (savedVideoUrl !== publicUrl) {
        throw new Error("Saved video row video_url does not match the generated public URL.");
    }
}

async function inspectStoredObjectCompatibility(
    supabase: ReturnType<typeof getSupabaseLibraryClient>,
    storagePath: string,
    fileName: string,
) {
    const download = await supabase.storage.from(VIDEOS_BUCKET).download(storagePath);
    if (download.error || !download.data) {
        throw new Error(`Uploaded video object could not be read from storage: ${getErrorMessage(download.error)}`);
    }
    const full = new Uint8Array(await download.data.arrayBuffer());
    const sampleSize = Math.min(256 * 1024, full.byteLength);
    const parts: Uint8Array[] = [full.slice(0, sampleSize)];
    if (full.byteLength > sampleSize) {
        parts.push(full.slice(Math.max(0, full.byteLength - sampleSize)));
    }
    const merged = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
    let offset = 0;
    for (const part of parts) {
        merged.set(part, offset);
        offset += part.byteLength;
    }
    return inspectVideoBytesForUploadCompatibility(merged, {
        mimeType: "video/mp4",
        fileName,
    });
}

async function saveVideoMetadata(request: Request, body: Record<string, unknown>, authUserId: string) {
    const supabase = getSupabaseLibraryClient();
    const providedPublicUrl = getRecordString(body, ["publicUrl", "video_url", "videoUrl"]);
    const storagePath = getRecordString(body, ["storagePath", "storage_path"]);
    const fileName = getRecordString(body, ["fileName", "file_name"], storagePath.split("/").pop() || "video.mp4");
    const fileSize = getRecordNumber(body, ["fileSize", "file_size"]);
    const cleanupOnFailure = body.cleanupOnFailure !== false;

    const privateVideosBucket = isPrivateVideosBucketPlaybackRequired();
    if (!storagePath) {
        return jsonResponse({
            error: "Video metadata is missing the storage path.",
            details: { providedPublicUrl, storagePath, authUserId },
        }, 400);
    }
    if (!privateVideosBucket && !providedPublicUrl) {
        return jsonResponse({
            error: "Video metadata is missing the Supabase Storage URL or path.",
            details: { providedPublicUrl, storagePath, authUserId },
        }, 400);
    }
    if (privateVideosBucket && isPermanentPublicVideoStorageUrl(providedPublicUrl)) {
        return jsonResponse({
            error: "Public Storage URLs cannot be persisted for private video uploads.",
            details: { storagePath, authUserId },
        }, 400);
    }

    const folderCheck = validateUserOwnedStoragePath(storagePath, authUserId);
    if (!folderCheck.ok) {
        return jsonResponse({
            error: folderCheck.error,
            details: { storagePath, authUserId },
        }, 403);
    }
    const validatedStoragePath = folderCheck.storagePath;

    const publicUrl = getPersistedVideoUrlForUpload(supabase, validatedStoragePath);
    const expectedProvided = privateVideosBucket ? persistedVideoUrlForPrivateBucket() : publicUrl;
    if (!privateVideosBucket && !publicUrl) {
        return jsonResponse({
            error: "Supabase did not return a public URL for the uploaded video.",
            details: { bucket: VIDEOS_BUCKET, storagePath, authUserId },
        }, 500);
    }
    if (providedPublicUrl !== expectedProvided) {
        return jsonResponse({
            error: "Video metadata URL does not match the uploaded storage path policy.",
            details: {
                providedPublicUrl,
                expectedPersistedUrl: expectedProvided,
                storagePath: validatedStoragePath,
                authUserId,
                privateVideosBucket,
            },
        }, 400);
    }

    let publicProbe: Awaited<ReturnType<typeof verifyUploadedVideoObject>>;
    try {
        publicProbe = await verifyUploadedVideoObject(supabase, validatedStoragePath, publicUrl);
    }
    catch (verificationError) {
        const cleanupError = cleanupOnFailure ? await cleanupUploadedVideoObject(supabase, validatedStoragePath) : null;
        return jsonResponse({
            error: getErrorMessage(verificationError),
            details: {
                storagePath: validatedStoragePath,
                publicUrl,
                authUserId,
                bucket: VIDEOS_BUCKET,
                cleanupOnFailure,
                cleanupError,
            },
        }, 500);
    }

    let inspection;
    try {
        inspection = await inspectStoredObjectCompatibility(supabase, validatedStoragePath, fileName);
    }
    catch (inspectError) {
        const cleanupError = cleanupOnFailure ? await cleanupUploadedVideoObject(supabase, validatedStoragePath) : null;
        return jsonResponse({
            error: VIDEO_UPLOAD_INCOMPATIBLE_USER_MESSAGE,
            details: {
                reason: getErrorMessage(inspectError),
                storagePath: validatedStoragePath,
                cleanupOnFailure,
                cleanupError,
                compatibilityStatus: "unknown",
            },
        }, 400);
    }

    if (!inspection.canPublish) {
        const cleanupError = await cleanupUploadedVideoObject(supabase, validatedStoragePath);
        return jsonResponse({
            error: VIDEO_UPLOAD_INCOMPATIBLE_USER_MESSAGE,
            details: {
                storagePath: validatedStoragePath,
                compatibilityStatus: inspection.compatibilityStatus,
                compatibilityReason: inspection.compatibilityReason,
                videoCodec: inspection.videoCodec,
                audioCodec: inspection.audioCodec,
                container: inspection.container,
                cleanupError,
            },
        }, 400);
    }

    const publishMeta = buildCompatibleVideoPublishMetadata(inspection);
    const uploadIdentity = buildUploadOperationIdentity(authUserId, validatedStoragePath);
    const existingVideo = await findExistingVideoMetadataForUploadIdentity(supabase, uploadIdentity);
    if (!existingVideo.ok) {
        return jsonResponse({
            error: existingVideo.error,
            details: {
                storagePath: validatedStoragePath,
                authUserId,
                lookupError: existingVideo.lookupError,
            },
        }, existingVideo.status);
    }
    if (existingVideo.existing) {
        return jsonResponse({
            publicUrl,
            storagePath: validatedStoragePath,
            fileName,
            fileSize,
            contentType: publicProbe.contentType || "video/mp4",
            compatibility: publishMeta,
            verification: {
                storageObjectExists: true,
                publicUrlStatus: publicProbe.status,
                contentType: publicProbe.contentType,
                contentLength: publicProbe.contentLength,
                rowHasRealUuid: true,
                storagePathMatches: true,
                videoUrlMatches: true,
                codecsVerified: true,
            },
            video: existingVideo.existing,
            idempotentReplay: true,
        });
    }

    const createdAt = new Date().toISOString();
    const videoTitle = getRecordString(body, ["title"], fileName.replace(/\.[^/.]+$/, "") || "Untitled video");
    const artistName = getRecordString(body, ["artist_name", "artistName", "creator", "description"], "Unknown creator");
    const producerName = getRecordString(body, ["producer_name", "producerName", "producer"]);
    const producerId = getNullableUuid(getNullableRecordString(body, ["producer_id", "producerId"]));
    const producerProfileId = getNullableUuid(getNullableRecordString(body, ["producer_profile_id", "producerProfileId"])) || producerId;
    const albumId = getNullableUuid(getNullableRecordString(body, ["album_id", "albumId"]));
    const coverUrl = getRecordString(body, ["cover_url", "coverUrl", "cover", "thumbnail_url", "thumbnailUrl"], "/music-data-base-logo.png");
    const videoRow: Record<string, unknown> = {
        id: safeRandomUUID(),
        user_id: authUserId,
        artist_id: getNullableUuid(getRecordString(body, ["artist_id", "artistId"], authUserId)) || authUserId,
        title: videoTitle,
        description: getRecordString(body, ["description"], artistName),
        artist_name: artistName,
        producer: producerName,
        producer_name: producerName,
        producer_id: producerId,
        producer_profile_id: producerProfileId,
        album_id: albumId,
        category: getRecordString(body, ["category"], "Music Video"),
        video_url: publicUrl,
        cover_url: coverUrl,
        thumbnail_url: coverUrl,
        storage_path: validatedStoragePath,
        file_name: fileName,
        file_size: fileSize,
        video_codec: publishMeta.video_codec,
        audio_codec: publishMeta.audio_codec,
        mobile_compatible: publishMeta.mobile_compatible,
        mime_type: publishMeta.mime_type,
        container: publishMeta.container,
        compatibility_status: publishMeta.compatibility_status,
        compatibility_reason: publishMeta.compatibility_reason,
        views: 0,
        likes: 0,
        created_at: createdAt,
    };

    const supabaseForCredits = getSupabaseLibraryClient();
    const creditsParsed = readProducerCreditsBody(body);
    if (!creditsParsed.ok) {
        return jsonResponse({ error: creditsParsed.error }, 400);
    }
    let producerCredits = creditsParsed.credits;
    if (producerCredits.length === 0) {
        producerCredits = creditsFromLegacyFields(producerName, producerProfileId || producerId);
    }
    if (producerCredits.length > 0) {
        producerCredits = await enrichProducerCreditsFromRegistry(supabaseForCredits, producerCredits);
        applyLegacyProducerFieldsFromCredits(videoRow, producerCredits);
        videoRow.producer_name = videoRow.producer;
    }

    console.log("[api/video-upload] VIDEO METADATA INSERT", {
        authUserId,
        bucket: VIDEOS_BUCKET,
        storagePath,
        publicUrl,
        compatibility: publishMeta,
        videoRow,
    });

    const videoInsert = await insertVideoRowWithFallback(supabase, videoRow);
    if (videoInsert.error || !videoInsert.data) {
        const insertError = videoInsert.error || "Supabase inserted no video row.";
        const uniqueReplay = await resolveOwnedMetadataIdempotentReplay(
            supabase,
            uploadIdentity,
            insertError,
            "video",
        );
        if (uniqueReplay.replay) {
            return jsonResponse({
                publicUrl,
                storagePath: validatedStoragePath,
                fileName,
                fileSize,
                contentType: publicProbe.contentType || "video/mp4",
                compatibility: publishMeta,
                video: uniqueReplay.row,
                idempotentReplay: true,
            });
        }
        if (uniqueReplay.lookupError && !uniqueReplay.lookupError.ok) {
            return jsonResponse({
                error: uniqueReplay.lookupError.error,
                details: {
                    storagePath: validatedStoragePath,
                    authUserId,
                    lookupError: uniqueReplay.lookupError.lookupError,
                },
            }, uniqueReplay.lookupError.status);
        }
        if (!isPostgresUniqueViolation(insertError)) {
            const insertErrorMessage = getErrorMessage(videoInsert.error || "Supabase inserted no video row.");
            if (insertErrorMessage.includes("producer_credits database column")) {
                return jsonResponse({ error: insertErrorMessage }, 503);
            }
            const cleanupError = cleanupOnFailure ? await cleanupUploadedVideoObject(supabase, validatedStoragePath) : null;
            return jsonResponse({
                error: insertErrorMessage,
                details: {
                    ...((getErrorDetails(videoInsert.error) || {}) as Record<string, unknown>),
                    insertPayload: videoRow,
                    authUserId,
                    bucket: VIDEOS_BUCKET,
                    storagePath: validatedStoragePath,
                    cleanupOnFailure,
                    cleanupError,
                },
            }, 500);
        }
        return jsonResponse({
            error: "Video metadata save conflicted with an existing upload row but the owned row could not be read back.",
            details: {
                storagePath: validatedStoragePath,
                authUserId,
                code: "23505",
            },
        }, 500);
    }

    try {
        assertSavedVideoRow(videoInsert.data as unknown as Record<string, unknown>, validatedStoragePath, publicUrl);
    }
    catch (verificationError) {
        const cleanupError = cleanupOnFailure ? await cleanupUploadedVideoObject(supabase, validatedStoragePath) : null;
        return jsonResponse({
            error: getErrorMessage(verificationError),
            details: {
                savedVideo: videoInsert.data,
                storagePath: validatedStoragePath,
                publicUrl,
                authUserId,
                cleanupOnFailure,
                cleanupError,
            },
        }, 500);
    }

    return jsonResponse({
        publicUrl,
        storagePath: validatedStoragePath,
        fileName,
        fileSize,
        contentType: publicProbe.contentType || "video/mp4",
        compatibility: publishMeta,
        verification: {
            storageObjectExists: true,
            publicUrlStatus: publicProbe.status,
            contentType: publicProbe.contentType,
            contentLength: publicProbe.contentLength,
            rowHasRealUuid: true,
            storagePathMatches: true,
            videoUrlMatches: true,
            codecsVerified: true,
        },
        video: videoInsert.data,
    });
}

export async function GET() {
    const serviceRoleEnv = describeServiceRoleEnv();
    const libraryKeySource = readSupabaseLibraryKeySource();
    return jsonResponse({
        ok: true,
        route: "/api/video-upload",
        bucket: VIDEOS_BUCKET,
        serviceRoleEnv,
        libraryKeySource: libraryKeySource.keySource,
        decodedRole: serviceRoleEnv.role ?? libraryKeySource.role,
        decodedRef: serviceRoleEnv.projectRef ?? libraryKeySource.projectRef,
        authorizationLength: null,
        message: "POST JSON prepare-storage-upload, POST multipart direct-storage-upload fallback, then POST metadata JSON.",
    });
}

export async function OPTIONS() {
    return jsonResponse({ ok: true, methods: ["POST"] });
}

export async function POST(request: Request) {
    try {
        const contentTypeHeader = request.headers.get("content-type") || "";

        if (contentTypeHeader.toLowerCase().includes("multipart/form-data")) {
            const formData = await request.formData();
            const mode = String(formData.get("mode") || "direct-storage-upload").trim();
            const sessionUserId = String(formData.get("sessionUserId") || "").trim();
            const userId = String(formData.get("userId") || "").trim();
            const storagePath = String(formData.get("storagePath") || formData.get("storage_path") || "").trim();
            const file = getFormFile(formData.get("file"));
            const contentType = String(formData.get("contentType") || formData.get("content_type") || "").trim();
            const sessionTokens = getSessionTokensFromFormData(formData);

            const auth = await requireAuthenticatedUploadUser(request, [sessionUserId, userId], sessionTokens, "direct-storage-upload");
            if (!auth.ok) {
                return uploadAuthJsonResponse(auth, { uploadMethod: mode });
            }
            const uploadLock = getUploadLockFailure(auth.email);
            if (uploadLock) {
                return uploadAuthJsonResponse(uploadLock, { uploadMethod: mode, uploadsLocked: true });
            }

            if (mode !== "direct-storage-upload") {
                return jsonResponse({
                    error: `Unsupported multipart mode "${mode}". Use mode=direct-storage-upload.`,
                    details: { supportedModes: ["direct-storage-upload"] },
                }, 400);
            }
            if (!file) {
                return jsonResponse({ error: "Choose a video file for direct storage upload.", details: { mode } }, 400);
            }
            if (!storagePath) {
                return jsonResponse({ error: "storagePath is required for direct storage upload.", details: { authUserId: auth.userId } }, 400);
            }

            return directStorageUpload(
                request,
                file,
                storagePath,
                contentType || getVideoContentType(file),
                auth.userId,
            );
        }

        const rawBody = await request.text();
        let body: Record<string, unknown> = {};
        if (rawBody.trim()) {
            try {
                body = JSON.parse(rawBody) as Record<string, unknown>;
            }
            catch (parseError) {
                return jsonResponse({
                    error: "Invalid JSON body.",
                    details: { parseError: getErrorMessage(parseError) },
                }, 400);
            }
        }

        const requestMode = getRecordString(body, ["mode"]);
        if (requestMode === "prepare-storage-upload") {
            return handlePrepareStorageUpload(request, body);
        }

        if (!contentTypeHeader.toLowerCase().includes("application/json")) {
            return jsonResponse({
                error: "Send application/json or multipart/form-data to /api/video-upload.",
                details: { contentType: contentTypeHeader || "missing" },
            }, 415);
        }

        const sessionUserId = getRecordString(body, ["sessionUserId", "session_user_id"]);
        const userId = getRecordString(body, ["userId", "user_id"]);
        const sessionTokens = getSessionTokensFromRecord(body);

        const auth = await requireAuthenticatedUploadUser(request, [sessionUserId, userId], sessionTokens, "save-video-metadata");
        if (!auth.ok) {
            return uploadAuthJsonResponse(auth);
        }
        const uploadLock = getUploadLockFailure(auth.email);
        if (uploadLock) {
            return uploadAuthJsonResponse(uploadLock, { uploadsLocked: true });
        }

        return saveVideoMetadata(request, body, auth.userId);
    }
    catch (error) {
        console.error("[api/video-upload] Server error:", error);
        return jsonResponse({
            error: sharedGetErrorMessage(error),
            details: getErrorDetails(error),
            serviceRoleEnv: describeServiceRoleEnv(),
        }, 500);
    }
}
