import {
    buildUploadOperationIdentity,
    type UploadOperationIdentity,
} from "@/lib/upload-metadata-idempotency";

export { buildUploadOperationIdentity };

export async function findExistingMixtapeTrackForUploadIdentity(
    supabase: {
        from: (table: string) => {
            select: (columns: string) => {
                eq: (column: string, value: string) => {
                    eq: (column2: string, value2: string) => {
                        maybeSingle: () => PromiseLike<{
                            data: Record<string, unknown> | null;
                            error: { message?: string } | null;
                        }>;
                    };
                };
            };
        };
    },
    identity: UploadOperationIdentity,
) {
    const result = await supabase
        .from("mixtape_tracks")
        .select("*")
        .eq("user_id", identity.userId)
        .eq("storage_path", identity.storagePath)
        .maybeSingle();
    if (result.error) {
        return { ok: false as const, error: result.error.message || "Mixtape track lookup failed." };
    }
    return { ok: true as const, existing: result.data };
}