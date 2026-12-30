export type MixtapeUploadFetcher = (
    input: RequestInfo | URL,
    init?: RequestInit,
) => Promise<Response>;

export type SignedUploadPrepareResult = {
    bucket: string;
    storagePath: string;
    token: string;
    signedUrl: string;
    contentType: string;
    publicUrl?: string;
};

export async function prepareMixtapeUpload(
    fetcher: MixtapeUploadFetcher,
    input: {
        mixtapeId: string;
        userId: string;
        accessToken: string;
        action: "prepare-track" | "prepare-cover" | "prepare-continuous";
        fileName: string;
        contentType: string;
        fileSize: number;
    },
    signal?: AbortSignal,
) {
    const postPrepare = () => fetcher(`/api/mixtapes/${input.mixtapeId}/uploads`, {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            userId: input.userId,
            accessToken: input.accessToken,
            action: input.action,
            fileName: input.fileName,
            contentType: input.contentType,
            fileSize: input.fileSize,
        }),
    });
    let response = await postPrepare();
    if (response.status === 401 || response.status === 403) {
        response = await postPrepare();
    }
    const payload = await response.json().catch(() => ({})) as SignedUploadPrepareResult & { error?: string };
    if (!response.ok) throw new Error(payload.error || "Could not prepare mixtape upload.");
    return payload;
}

export async function uploadFileToSignedUrl(
    signedUrl: string,
    token: string,
    file: File,
    contentType: string,
    onProgress?: (ratio: number) => void,
    signal?: AbortSignal,
) {
    return new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", signedUrl);
        xhr.setRequestHeader("Content-Type", contentType);
        if (token) xhr.setRequestHeader("x-upsert", "false");
        xhr.upload.onprogress = (event) => {
            if (event.lengthComputable && onProgress) onProgress(event.loaded / event.total);
        };
        xhr.onabort = () => reject(new DOMException("Upload cancelled.", "AbortError"));
        xhr.onerror = () => reject(new Error("Mixtape upload transfer failed."));
        xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) resolve();
            else reject(new Error(`Mixtape upload failed (${xhr.status}).`));
        };
        if (signal) {
            signal.addEventListener("abort", () => xhr.abort(), { once: true });
        }
        xhr.send(file);
    });
}