import { MIXTAPE_BUCKET, validateMixtapeAudioDescriptor, validateMixtapeContinuousAudioDescriptor, validateMixtapeCoverDescriptor } from "@/lib/mixtape-validation";
import { getSupabaseServerClient } from "@/lib/server-supabase";

export async function verifyMixtapeStoredObject(input: {
    storagePath: string;
    fileName: string;
    contentType: string;
    expectedFileSize: number;
    kind: "track" | "continuous" | "cover";
}) {
    const supabase = getSupabaseServerClient();
    const folder = input.storagePath.split("/").slice(0, -1).join("/");
    const file = input.storagePath.split("/").pop() || "";
    const list = await supabase.storage.from(MIXTAPE_BUCKET).list(folder, { search: file, limit: 1 });
    if (list.error) {
        return { ok: false as const, error: list.error.message || "Storage verification failed." };
    }
    const entry = (list.data || []).find((row) => row.name === file);
    if (!entry) {
        return { ok: false as const, error: "Uploaded object was not found in private storage." };
    }
    const size = Number(entry.metadata?.size ?? entry.metadata?.contentLength ?? input.expectedFileSize);
    const descriptor = input.kind === "cover"
        ? validateMixtapeCoverDescriptor({ fileName: input.fileName, contentType: input.contentType, fileSize: size })
        : input.kind === "continuous"
            ? validateMixtapeContinuousAudioDescriptor({ fileName: input.fileName, contentType: input.contentType, fileSize: size })
            : validateMixtapeAudioDescriptor({ fileName: input.fileName, contentType: input.contentType, fileSize: size });
    if (!descriptor.ok) return descriptor;
    if (Math.abs(size - input.expectedFileSize) > Math.max(1024, input.expectedFileSize * 0.02)) {
        return { ok: false as const, error: "Stored object size does not match the declared upload size." };
    }
    return { ok: true as const, size };
}