/**
 * Upload metadata idempotency keyed by (user_id, storage_path).
 * One validated storage object path identifies one upload operation for a user.
 */

export type UploadOperationIdentity = {
    userId: string;
    storagePath: string;
};

export function buildUploadOperationIdentity(authUserId: string, validatedStoragePath: string): UploadOperationIdentity {
    return {
        userId: authUserId,
        storagePath: validatedStoragePath,
    };
}

type TableQueryClient = {
    from: (table: string) => {
        select: (columns: string) => {
            eq: (column: string, value: string) => {
                maybeSingle: () => PromiseLike<{
                    data: Record<string, unknown> | null;
                    error: { message?: string; code?: string } | null;
                }>;
            };
        };
    };
};

export type ExistingMetadataLookupResult =
    | { ok: true; existing: Record<string, unknown> | null }
    | { ok: false; status: 403 | 500; error: string; lookupError?: unknown };

export type IdempotentReplayResult =
    | { replay: true; row: Record<string, unknown> }
    | { replay: false; lookupError?: ExistingMetadataLookupResult };

export function isPostgresUniqueViolation(error: unknown): boolean {
    if (!error || typeof error !== "object") {
        return false;
    }
    const record = error as Record<string, unknown>;
    if (String(record.code || "") === "23505") {
        return true;
    }
    const message = String(record.message || record.details || "").toLowerCase();
    return message.includes("duplicate key")
        || message.includes("unique constraint")
        || message.includes("songs_storage_path_uidx")
        || message.includes("videos_storage_path_uidx");
}

export async function resolveOwnedMetadataIdempotentReplay(
    supabase: unknown,
    identity: UploadOperationIdentity,
    tableError: unknown,
    media: "song" | "video",
): Promise<IdempotentReplayResult> {
    if (!isPostgresUniqueViolation(tableError)) {
        return { replay: false };
    }
    const lookup = media === "song"
        ? await findExistingSongMetadataForUploadIdentity(supabase, identity)
        : await findExistingVideoMetadataForUploadIdentity(supabase, identity);
    if (!lookup.ok) {
        return { replay: false, lookupError: lookup };
    }
    if (lookup.existing) {
        return { replay: true, row: lookup.existing };
    }
    return { replay: false };
}

export async function findExistingSongMetadataForUploadIdentity(
    supabase: unknown,
    identity: UploadOperationIdentity,
): Promise<ExistingMetadataLookupResult> {
    return findExistingRowForUploadIdentity(supabase as TableQueryClient, "songs", identity, "id,title,artist,producer,producer_id,beat_id,album_id,category,type,audio_url,storage_path,cover_url,avatar_url,duration,plays,likes,created_at,user_id");
}

export async function findExistingVideoMetadataForUploadIdentity(
    supabase: unknown,
    identity: UploadOperationIdentity,
): Promise<ExistingMetadataLookupResult> {
    return findExistingRowForUploadIdentity(supabase as TableQueryClient, "videos", identity, VIDEO_IDEMPOTENT_SELECT);
}

const VIDEO_IDEMPOTENT_SELECT = [
    "id",
    "user_id",
    "title",
    "video_url",
    "storage_path",
    "created_at",
].join(",");

async function findExistingRowForUploadIdentity(
    supabase: TableQueryClient,
    table: string,
    identity: UploadOperationIdentity,
    selectColumns: string,
): Promise<ExistingMetadataLookupResult> {
    const lookup = await supabase
        .from(table)
        .select(selectColumns)
        .eq("storage_path", identity.storagePath)
        .maybeSingle();

    if (lookup.error) {
        return {
            ok: false,
            status: 500,
            error: `Could not look up existing ${table} metadata for this upload.`,
            lookupError: lookup.error,
        };
    }
    if (!lookup.data) {
        return { ok: true, existing: null };
    }
    const rowUserId = String(lookup.data.user_id || "");
    if (rowUserId && rowUserId !== identity.userId) {
        return {
            ok: false,
            status: 403,
            error: "An existing metadata row for this storage path belongs to another account.",
        };
    }
    return { ok: true, existing: lookup.data };
}