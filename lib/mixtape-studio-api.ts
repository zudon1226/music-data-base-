import type { Mixtape, MixtapeKind } from "@/lib/mixtape-types";

export type MixtapeStudioFetcher = (
    input: RequestInfo | URL,
    init?: RequestInit,
) => Promise<Response>;

export type TracklistSegment = {
    id?: string;
    position: number;
    startMs: number;
    endMs: number | null;
    segmentTitle: string;
    featuredArtistName: string;
    isrc: string;
    recordingRightsHolderRef: string;
    compositionRightsHolderRef: string;
    claimStatus: string;
};

export async function createMixtapeDraft(
    fetcher: MixtapeStudioFetcher,
    input: {
        userId: string;
        accessToken: string;
        mixtapeKind: MixtapeKind;
        title: string;
        description?: string;
        genre?: string;
        djDisplayName?: string;
        selectorDisplayName?: string;
        soundSystemName?: string;
        eventName?: string;
        recordedAt?: string | null;
    },
) {
    const response = await fetcher("/api/mixtapes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            userId: input.userId,
            accessToken: input.accessToken,
            mixtapeKind: input.mixtapeKind,
            title: input.title,
            description: input.description,
            genre: input.genre,
            djDisplayName: input.djDisplayName,
            selectorDisplayName: input.selectorDisplayName,
            soundSystemName: input.soundSystemName,
            eventName: input.eventName,
            recordedAt: input.recordedAt,
        }),
    });
    const payload = await response.json().catch(() => ({})) as { mixtape?: Mixtape; error?: string };
    if (!response.ok) throw new Error(payload.error || "Could not create mixtape draft.");
    if (!payload.mixtape) throw new Error("Mixtape draft response was empty.");
    return payload.mixtape;
}

export async function patchMixtape(
    fetcher: MixtapeStudioFetcher,
    input: {
        mixtapeId: string;
        userId: string;
        accessToken: string;
        patch: Record<string, unknown>;
    },
) {
    const response = await fetcher(`/api/mixtapes/${input.mixtapeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            userId: input.userId,
            accessToken: input.accessToken,
            ...input.patch,
        }),
    });
    const payload = await response.json().catch(() => ({})) as { mixtape?: Mixtape; error?: string };
    if (!response.ok) throw new Error(payload.error || "Could not update mixtape.");
    return payload.mixtape;
}

export async function loadMixtapeForStudio(
    fetcher: MixtapeStudioFetcher,
    mixtapeId: string,
    userId: string,
) {
    const response = await fetcher(`/api/mixtapes/${mixtapeId}?scope=mine&userId=${encodeURIComponent(userId)}`, {
        method: "GET",
    });
    const payload = await response.json().catch(() => ({})) as {
        mixtape?: Mixtape;
        tracks?: unknown[];
        canManage?: boolean;
        error?: string;
    };
    if (!response.ok) throw new Error(payload.error || "Could not load mixtape.");
    return payload;
}

export async function saveTracklistSegments(
    fetcher: MixtapeStudioFetcher,
    input: {
        mixtapeId: string;
        userId: string;
        accessToken: string;
        segments: TracklistSegment[];
    },
) {
    const response = await fetcher(`/api/mixtapes/${input.mixtapeId}/tracklist`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            userId: input.userId,
            accessToken: input.accessToken,
            segments: input.segments,
        }),
    });
    const payload = await response.json().catch(() => ({})) as { segments?: TracklistSegment[]; error?: string };
    if (!response.ok) throw new Error(payload.error || "Could not save tracklist.");
    return payload.segments || [];
}

export async function runMixtapeFingerprintScan(
    fetcher: MixtapeStudioFetcher,
    input: {
        mixtapeId: string;
        userId: string;
        accessToken: string;
        durationMs: number;
    },
) {
    const response = await fetcher(`/api/mixtapes/${input.mixtapeId}/fingerprint`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            userId: input.userId,
            accessToken: input.accessToken,
            durationMs: input.durationMs,
            provider: "mock",
        }),
    });
    const payload = await response.json().catch(() => ({})) as { job?: Record<string, unknown>; error?: string };
    if (!response.ok) throw new Error(payload.error || "Fingerprint scan failed.");
    return payload.job;
}