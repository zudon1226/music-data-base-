/**
 * Deferred signed playback for catalog videos in the private `videos` bucket.
 *
 * Catalog rows for private-bucket projects carry no synchronous playable URL (`video_url` is empty by design).
 * `playVideo()` opens the viewer first, and the signed URL is fetched afterwards from
 * `POST /api/videos/{id}/playback`. A signed URL may only ever be applied to the video it was requested for.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const SIGNED_VIDEO_PLAYBACK_LOADING_MESSAGE = "Loading video…";
export const SIGNED_VIDEO_PLAYBACK_UNAVAILABLE_MESSAGE = "This video could not be loaded right now. Please try again.";
export const REDACTED_SIGNED_URL = "[redacted-signed-url]";

export type DeferredSignedPlaybackCandidate = {
    id?: unknown;
    storagePath?: unknown;
    storage_path?: unknown;
};

export function isDeferredSignedCatalogPlaybackEligible(
    video: DeferredSignedPlaybackCandidate | null | undefined,
    options: { signedPlaybackEnabled: boolean; isPodcastEpisode: boolean },
) {
    if (!video || !options.signedPlaybackEnabled || options.isPodcastEpisode) {
        return false;
    }
    const id = String(video.id ?? "").trim();
    const storagePath = String(video.storagePath || video.storage_path || "").trim();
    return UUID_PATTERN.test(id) && storagePath.length > 0;
}

const PODCAST_RECORD_KEYS = ["podcastId", "podcast_id", "episodeType", "episode_type"] as const;

/** Record-level form of the same rule, for untyped stored or API records (queue items, queue rows). */
export function isDeferredSignedPlaybackRecordEligible(record: Record<string, unknown>, signedPlaybackEnabled: boolean) {
    const isPodcastEpisode = PODCAST_RECORD_KEYS.some((key) => String(record[key] ?? "").trim().length > 0);
    return isDeferredSignedCatalogPlaybackEligible(record, { signedPlaybackEnabled, isPodcastEpisode });
}

export type VideoPlayStartPlan =
    | { kind: "immediate"; url: string }
    | { kind: "deferred-signed" }
    | { kind: "missing-url" };

export function planVideoPlayStart(immediateUrl: string, deferredSignedEligible: boolean): VideoPlayStartPlan {
    const url = String(immediateUrl || "").trim();
    if (url) {
        return { kind: "immediate", url };
    }
    return deferredSignedEligible ? { kind: "deferred-signed" } : { kind: "missing-url" };
}

export type SignedCatalogPlaybackStatus = "pending" | "ready" | "failed";

export type SignedCatalogPlaybackState = {
    videoId: string;
    status: SignedCatalogPlaybackStatus;
    url: string;
};

export const EMPTY_SIGNED_CATALOG_PLAYBACK: SignedCatalogPlaybackState = { videoId: "", status: "pending", url: "" };

/** A result recorded for another video is never returned; that video is still pending. */
export function selectSignedCatalogPlaybackForVideo(
    state: SignedCatalogPlaybackState,
    videoId: string,
): { status: SignedCatalogPlaybackStatus; url: string } {
    if (!videoId || state.videoId !== videoId) {
        return { status: "pending", url: "" };
    }
    return { status: state.status, url: state.status === "ready" ? state.url : "" };
}

export type SignedPlaybackRequestTicket = { videoId: string; sequence: number };

export function createSignedPlaybackRequestTracker() {
    let sequence = 0;
    return {
        begin(videoId: string): SignedPlaybackRequestTicket {
            sequence += 1;
            return { videoId, sequence };
        },
        isLatest(ticket: SignedPlaybackRequestTicket) {
            return ticket.sequence === sequence;
        },
    };
}

/** A stalled request (for example, an unreachable dev server behind adb reverse) must not stay pending forever. */
export const SIGNED_VIDEO_PLAYBACK_REQUEST_TIMEOUT_MS = 12_000;

export type SignedPlaybackInterruption = "timeout" | "aborted";

export type SignedCatalogPlaybackResult =
    | { ok: true; signedUrl: string; expiresInSeconds?: number }
    | { ok: false; status: number; error: string; reason?: SignedPlaybackInterruption };

const TIMED_OUT_RESULT: SignedCatalogPlaybackResult = { ok: false, status: 0, error: "signed playback request timed out", reason: "timeout" };
const ABORTED_RESULT: SignedCatalogPlaybackResult = { ok: false, status: 0, error: "signed playback request aborted", reason: "aborted" };

type SignedPlaybackFetch = (
    input: string,
    init: { method: string; headers: Record<string, string>; body: string; cache: "no-store"; signal: AbortSignal },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/**
 * Public catalog rows are signed without a session. Non-public rows (owner or admin preview) answer 404
 * anonymously, so only then is the request repeated with the existing session Bearer token.
 *
 * Both attempts share one deadline (`timeoutMs`). A caller `signal` aborting is reported as `reason: "aborted"`,
 * the deadline as `reason: "timeout"`, so cancellation on a video switch is never shown as a playback failure.
 */
export async function requestCatalogVideoSignedPlayback(
    videoId: string,
    options: { fetchImpl?: SignedPlaybackFetch; getAccessToken?: () => string; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<SignedCatalogPlaybackResult> {
    if (!videoId) {
        return { ok: false, status: 0, error: "missing video id" };
    }
    if (options.signal?.aborted) {
        return ABORTED_RESULT;
    }
    const fetchImpl = options.fetchImpl ?? (globalThis.fetch as unknown as SignedPlaybackFetch);
    const path = `/api/videos/${encodeURIComponent(videoId)}/playback`;
    const controller = new AbortController();
    let interruption: SignedPlaybackInterruption | null = null;
    let rejectInterrupted: (error: Error) => void = () => undefined;
    const interrupted = new Promise<never>((_, reject) => {
        rejectInterrupted = reject;
    });
    interrupted.catch(() => undefined);
    const interrupt = (reason: SignedPlaybackInterruption) => {
        if (interruption) {
            return;
        }
        interruption = reason;
        controller.abort();
        rejectInterrupted(new Error(reason));
    };
    const onCallerAbort = () => interrupt("aborted");
    options.signal?.addEventListener("abort", onCallerAbort, { once: true });
    const timer = setTimeout(() => interrupt("timeout"), Math.max(0, options.timeoutMs ?? SIGNED_VIDEO_PLAYBACK_REQUEST_TIMEOUT_MS));
    // Racing against `interrupted` bounds fetch implementations and response bodies that ignore the abort signal.
    const bounded = <T>(promise: Promise<T>) => Promise.race([promise, interrupted]);

    const attempt = async (accessToken: string): Promise<SignedCatalogPlaybackResult> => {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (accessToken) {
            headers.Authorization = `Bearer ${accessToken}`;
        }
        const response = await bounded(fetchImpl(path, { method: "POST", headers, body: "{}", cache: "no-store", signal: controller.signal }));
        const data = (await bounded(response.json().catch(() => ({})))) as { signedUrl?: unknown; error?: unknown; expiresIn?: unknown };
        const signedUrl = typeof data?.signedUrl === "string" ? data.signedUrl.trim() : "";
        if (response.ok && signedUrl) {
            const expiresInSeconds = Number(data.expiresIn);
            return Number.isFinite(expiresInSeconds) && expiresInSeconds > 0
                ? { ok: true, signedUrl, expiresInSeconds }
                : { ok: true, signedUrl };
        }
        return {
            ok: false,
            status: response.status,
            error: typeof data?.error === "string" && data.error ? data.error : "unknown",
        };
    };
    try {
        const anonymous = await attempt("");
        if (anonymous.ok || anonymous.status !== 404) {
            return anonymous;
        }
        const accessToken = String(options.getAccessToken?.() || "").trim();
        if (!accessToken) {
            return anonymous;
        }
        return await attempt(accessToken);
    }
    catch (error) {
        if (interruption === "timeout") {
            return TIMED_OUT_RESULT;
        }
        if (interruption === "aborted") {
            return ABORTED_RESULT;
        }
        return { ok: false, status: 0, error: error instanceof Error ? error.message : String(error) };
    }
    finally {
        clearTimeout(timer);
        options.signal?.removeEventListener("abort", onCallerAbort);
    }
}

export const SIGNED_VIDEO_PLAYBACK_CACHE_MAX_ENTRIES = 8;
/** Assumed signed URL lifetime when the playback route does not report `expiresIn`. */
export const SIGNED_VIDEO_PLAYBACK_FALLBACK_TTL_SECONDS = 600;
/**
 * A cached signed URL is reused for this share of its lifetime only, so a video started from the cache still
 * has the remaining lifetime for its later range requests.
 */
export const SIGNED_VIDEO_PLAYBACK_CACHE_REUSE_FRACTION = 0.5;

export function signedPlaybackCacheReuseMs(expiresInSeconds?: number) {
    const seconds = typeof expiresInSeconds === "number" && Number.isFinite(expiresInSeconds) && expiresInSeconds > 0
        ? expiresInSeconds
        : SIGNED_VIDEO_PLAYBACK_FALLBACK_TTL_SECONDS;
    return Math.floor(seconds * SIGNED_VIDEO_PLAYBACK_CACHE_REUSE_FRACTION * 1000);
}

/** Small per-video cache of signed URLs. Lookups are keyed by video ID only; entries past their reuse window are dropped. */
export function createSignedPlaybackUrlCache(options: { now?: () => number; maxEntries?: number } = {}) {
    const now = options.now ?? Date.now;
    const maxEntries = Math.max(1, options.maxEntries ?? SIGNED_VIDEO_PLAYBACK_CACHE_MAX_ENTRIES);
    const entries = new Map<string, { url: string; reuseUntil: number }>();
    return {
        get(videoId: string) {
            const entry = videoId ? entries.get(videoId) : undefined;
            if (!entry) {
                return "";
            }
            entries.delete(videoId);
            if (now() >= entry.reuseUntil) {
                return "";
            }
            entries.set(videoId, entry);
            return entry.url;
        },
        set(videoId: string, url: string, expiresInSeconds?: number) {
            const clean = String(url || "").trim();
            if (!videoId || !clean) {
                return;
            }
            entries.delete(videoId);
            entries.set(videoId, { url: clean, reuseUntil: now() + signedPlaybackCacheReuseMs(expiresInSeconds) });
            while (entries.size > maxEntries) {
                const oldest = entries.keys().next().value;
                if (oldest === undefined) {
                    break;
                }
                entries.delete(oldest);
            }
        },
        delete(videoId: string) {
            entries.delete(videoId);
        },
        get size() {
            return entries.size;
        },
    };
}

export type SignedPlaybackUrlCache = ReturnType<typeof createSignedPlaybackUrlCache>;
export type SignedPlaybackRequestTracker = ReturnType<typeof createSignedPlaybackRequestTracker>;

export type SignedCatalogPlaybackResolution =
    | { kind: "ready"; videoId: string; url: string; fromCache: boolean }
    | { kind: "failed"; videoId: string; status: number; error: string; timedOut: boolean }
    | { kind: "superseded" };

/**
 * One signed-playback attempt for the active video. Results for a request that was aborted or is no longer the
 * latest are `superseded` and must be ignored by the caller.
 */
export async function resolveSignedCatalogPlayback(
    videoId: string,
    deps: {
        cache: SignedPlaybackUrlCache;
        tracker: SignedPlaybackRequestTracker;
        signal?: AbortSignal;
        request: (videoId: string, signal?: AbortSignal) => Promise<SignedCatalogPlaybackResult>;
    },
): Promise<SignedCatalogPlaybackResolution> {
    const ticket = deps.tracker.begin(videoId);
    const cachedUrl = deps.cache.get(videoId);
    const result = cachedUrl ? null : await deps.request(videoId, deps.signal);
    if (result?.ok) {
        deps.cache.set(videoId, result.signedUrl, result.expiresInSeconds);
    }
    if (deps.signal?.aborted || !deps.tracker.isLatest(ticket)) {
        return { kind: "superseded" };
    }
    if (cachedUrl) {
        return { kind: "ready", videoId, url: cachedUrl, fromCache: true };
    }
    if (!result || !result.ok) {
        if (result?.reason === "aborted") {
            return { kind: "superseded" };
        }
        return {
            kind: "failed",
            videoId,
            status: result?.status ?? 0,
            error: result?.error ?? "unknown",
            timedOut: result?.reason === "timeout",
        };
    }
    return { kind: "ready", videoId, url: result.signedUrl, fromCache: false };
}

/**
 * Selecting the active video again while its signed URL is pending or failed starts a fresh attempt.
 * Selecting a different video starts its own request through the active-video change.
 */
export function shouldRestartSignedPlayback(status: SignedCatalogPlaybackStatus, isActiveVideo: boolean) {
    return status === "failed" || (status === "pending" && isActiveVideo);
}

export function isSignedStorageUrl(value: string) {
    const clean = String(value || "").trim();
    if (!clean) {
        return false;
    }
    if (clean.includes("/storage/v1/object/sign/")) {
        return true;
    }
    return /[?&]token=/i.test(clean);
}

/** Shallow copy of a console payload with signed storage URLs replaced, so capability tokens never reach logs. */
export function redactSignedUrlsForLog<T extends Record<string, unknown>>(payload: T): T {
    const redacted: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(payload)) {
        redacted[key] = typeof value === "string" && isSignedStorageUrl(value) ? REDACTED_SIGNED_URL : value;
    }
    return redacted as T;
}
