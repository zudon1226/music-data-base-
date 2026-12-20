/**
 * Reads of a `videos` row before PATCH and DELETE. `producer_profile_id` is not created by any migration
 * on `videos` (only on `albums`), so projects without it must still allow view counts, owner edits and
 * owner deletes.
 */

export const VIDEO_UPDATE_READ_SELECT = "id,views,user_id,artist_id,producer_id,producer_profile_id";
export const VIDEO_UPDATE_READ_SELECT_WITHOUT_PRODUCER_PROFILE = "id,views,user_id,artist_id,producer_id";
export const VIDEO_DELETE_READ_SELECT = "storage_path,video_url,user_id,artist_id,producer_id,producer_profile_id";
export const VIDEO_DELETE_READ_SELECT_WITHOUT_PRODUCER_PROFILE = "storage_path,video_url,user_id,artist_id,producer_id";

export type VideoUpdateReadRow = {
    id: string;
    views?: number | null;
    user_id?: string | null;
    artist_id?: string | null;
    producer_id?: string | null;
    producer_profile_id?: string | null;
};

export type VideoDeleteReadRow = {
    storage_path?: string | null;
    video_url?: string | null;
    user_id?: string | null;
    artist_id?: string | null;
    producer_id?: string | null;
    producer_profile_id?: string | null;
};

type VideoReadResult<Row> = { data: Row | null; error: unknown };

/** Runs `select(columns).eq("id", id).maybeSingle()` on `videos`. */
export type VideoUpdateRowReader = (columns: string) => PromiseLike<{ data: unknown; error: unknown }>;

export function isUndefinedColumnError(error: unknown, column: string) {
    if (!error || typeof error !== "object") {
        return false;
    }
    const record = error as Record<string, unknown>;
    return String(record.code || "") === "42703" && String(record.message || "").includes(column);
}

async function readWithProducerProfileFallback<Row>(
    readRow: VideoUpdateRowReader,
    columns: string,
    columnsWithoutProducerProfile: string,
): Promise<VideoReadResult<Row>> {
    const read = async (select: string): Promise<VideoReadResult<Row>> => {
        const { data, error } = await readRow(select);
        return { data: (data as Row | null) ?? null, error };
    };
    const primary = await read(columns);
    if (!primary.error || !isUndefinedColumnError(primary.error, "producer_profile_id")) {
        return primary;
    }
    return read(columnsWithoutProducerProfile);
}

export function readVideoRowForUpdate(readRow: VideoUpdateRowReader) {
    return readWithProducerProfileFallback<VideoUpdateReadRow>(
        readRow,
        VIDEO_UPDATE_READ_SELECT,
        VIDEO_UPDATE_READ_SELECT_WITHOUT_PRODUCER_PROFILE,
    );
}

export function readVideoRowForDelete(readRow: VideoUpdateRowReader) {
    return readWithProducerProfileFallback<VideoDeleteReadRow>(
        readRow,
        VIDEO_DELETE_READ_SELECT,
        VIDEO_DELETE_READ_SELECT_WITHOUT_PRODUCER_PROFILE,
    );
}
