/**
 * Provider-neutral fingerprinting (mock implementation only — no paid vendor calls).
 */

export type FingerprintProviderId = "mock" | "acrcloud" | "audible_magic" | "pex";

export type FingerprintSegmentInput = {
    contentType: string;
    contentId: string;
    durationMs: number;
    segmentWindowMs?: number;
};

export type IdentificationMatch = {
    vendorTrackId: string;
    isrc: string;
    title: string;
    artistName: string;
    startMs: number;
    endMs: number | null;
    confidence: number;
};

export type FingerprintJobResult = {
    provider: FingerprintProviderId;
    matches: IdentificationMatch[];
    summary: Record<string, unknown>;
};

const MOCK_CATALOG: IdentificationMatch[] = [
    {
        vendorTrackId: "mock:track:001",
        isrc: "US-MOCK-00000001",
        title: "Example Recording",
        artistName: "Featured Artist",
        startMs: 0,
        endMs: 30_000,
        confidence: 0.91,
    },
];

export function planFingerprintSegments(durationMs: number, windowMs = 10_000) {
    const segments: Array<{ startMs: number; endMs: number }> = [];
    const step = Math.max(5_000, windowMs);
    for (let start = 0; start < durationMs; start += step) {
        segments.push({ startMs: start, endMs: Math.min(durationMs, start + windowMs) });
    }
    return segments;
}

/** Mock provider: deterministic segment matches without network I/O. */
export async function runMockFingerprintJob(input: FingerprintSegmentInput): Promise<FingerprintJobResult> {
    const windowMs = input.segmentWindowMs ?? 10_000;
    const segments = planFingerprintSegments(input.durationMs, windowMs);
    const matches = segments.flatMap((segment, index) => MOCK_CATALOG.map((row) => ({
        ...row,
        startMs: segment.startMs,
        endMs: segment.endMs,
        vendorTrackId: `${row.vendorTrackId}:${index}`,
    })));
    return {
        provider: "mock",
        matches,
        summary: {
            segmentCount: segments.length,
            matchCount: matches.length,
            mode: "mock",
        },
    };
}

export async function runFingerprintJob(
    provider: FingerprintProviderId,
    input: FingerprintSegmentInput,
): Promise<FingerprintJobResult> {
    if (provider !== "mock") {
        throw new Error(`Fingerprint provider "${provider}" is not activated (vendor integration requires owner authorization).`);
    }
    return runMockFingerprintJob(input);
}

export type ManualMatchCorrection = {
    matchId: string;
    resolution: "confirmed" | "rejected" | "unresolved";
    note?: string;
};

/** Manual review only — does not confer legal authorization or ownership. */
export function applyManualMatchCorrections(
    matches: IdentificationMatch[],
    corrections: ManualMatchCorrection[],
) {
    const byId = new Map(corrections.map((row) => [row.matchId, row]));
    return matches.map((match, index) => {
        const key = `${match.vendorTrackId}:${index}`;
        const correction = byId.get(match.vendorTrackId) || byId.get(key);
        if (!correction) return { match, resolution: "unresolved" as const };
        return { match, resolution: correction.resolution, note: correction.note || "" };
    });
}