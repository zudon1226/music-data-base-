import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTsJiti } from "./test-ts-jiti.mjs";

const jiti = createTsJiti();
const deferred = jiti("./video-deferred-signed-playback.ts");

const VIDEO_A = "d515c819-e1a1-4332-98f4-bf9c99989fbc";
const VIDEO_B = "d04872f4-4428-4572-9aac-73564426d952";
const SIGNED_A = `https://example-ref.supabase.co/storage/v1/object/sign/videos/owner/a.mp4?token=synthetic-a`;
const SIGNED_B = `https://example-ref.supabase.co/storage/v1/object/sign/videos/owner/b.mp4?token=synthetic-b`;
const SESSION_TOKEN = "synthetic-session-token";

function privateCatalogVideo(id = VIDEO_A) {
    return { id, title: "MDB Staging Video Test", video_url: "", storage_path: "owner/a.mp4" };
}

function fakeFetch(responses) {
    const calls = [];
    const queue = [...responses];
    const fetchImpl = async (input, init) => {
        calls.push({ input, init });
        const next = queue.shift();
        if (!next) throw new Error("unexpected extra fetch");
        if (next instanceof Error) throw next;
        return {
            ok: next.status >= 200 && next.status < 300,
            status: next.status,
            json: async () => {
                if (next.body === undefined) throw new SyntaxError("no json");
                return next.body;
            },
        };
    };
    return { fetchImpl, calls };
}

function deferredPromise() {
    let resolve;
    const promise = new Promise((r) => {
        resolve = r;
    });
    return { promise, resolve };
}

// Eligibility: private-bucket catalog video with no immediate URL enters deferred playback.
{
    const enabled = { signedPlaybackEnabled: true, isPodcastEpisode: false };
    assert.equal(deferred.isDeferredSignedCatalogPlaybackEligible(privateCatalogVideo(), enabled), true);
    assert.equal(deferred.isDeferredSignedCatalogPlaybackEligible({ id: VIDEO_A, storagePath: "owner/a.mp4" }, enabled), true);
    assert.deepEqual(deferred.planVideoPlayStart("", true), { kind: "deferred-signed" });

    assert.equal(deferred.isDeferredSignedCatalogPlaybackEligible(privateCatalogVideo(), { signedPlaybackEnabled: false, isPodcastEpisode: false }), false);
    assert.equal(deferred.isDeferredSignedCatalogPlaybackEligible({ id: "local-upload-1", storage_path: "owner/a.mp4" }, enabled), false);
    assert.equal(deferred.isDeferredSignedCatalogPlaybackEligible({ id: VIDEO_A, storage_path: "", video_url: "" }, enabled), false);
    assert.equal(deferred.isDeferredSignedCatalogPlaybackEligible(null, enabled), false);
}

// Ordinary videos without deferred playback keep the missing-URL outcome; immediate URLs are unchanged.
{
    assert.deepEqual(deferred.planVideoPlayStart("", false), { kind: "missing-url" });
    assert.deepEqual(deferred.planVideoPlayStart("   ", false), { kind: "missing-url" });
    assert.deepEqual(
        deferred.planVideoPlayStart("https://cdn.example.test/video.mp4", true),
        { kind: "immediate", url: "https://cdn.example.test/video.mp4" },
    );
}

// Podcast video playback is never deferred and keeps its explicit URL.
{
    const podcastVideo = { id: VIDEO_A, storage_path: "owner/a.mp4", playableUrl: "https://cdn.example.test/episode.mp4" };
    assert.equal(
        deferred.isDeferredSignedCatalogPlaybackEligible(podcastVideo, { signedPlaybackEnabled: true, isPodcastEpisode: true }),
        false,
    );
    assert.deepEqual(deferred.planVideoPlayStart("", false), { kind: "missing-url" });
    assert.deepEqual(
        deferred.planVideoPlayStart(podcastVideo.playableUrl, false),
        { kind: "immediate", url: podcastVideo.playableUrl },
    );
}

// Signed URL resolves anonymously for public catalog rows; no Authorization header is sent.
{
    const { fetchImpl, calls } = fakeFetch([{ status: 200, body: { ok: true, signedUrl: SIGNED_A } }]);
    const result = await deferred.requestCatalogVideoSignedPlayback(VIDEO_A, { fetchImpl, getAccessToken: () => SESSION_TOKEN });
    assert.deepEqual(result, { ok: true, signedUrl: SIGNED_A });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].input, `/api/videos/${VIDEO_A}/playback`);
    assert.equal(calls[0].init.method, "POST");
    assert.equal(calls[0].init.cache, "no-store");
    assert.equal("Authorization" in calls[0].init.headers, false);

    const state = { videoId: VIDEO_A, status: "ready", url: result.signedUrl };
    assert.deepEqual(deferred.selectSignedCatalogPlaybackForVideo(state, VIDEO_A), { status: "ready", url: SIGNED_A });
}

// Non-public rows (owner/admin preview) answer 404 anonymously; only then is the session Bearer attached.
{
    const { fetchImpl, calls } = fakeFetch([
        { status: 404, body: { error: "Video not found.", code: "NOT_FOUND" } },
        { status: 200, body: { ok: true, signedUrl: SIGNED_A, accessMode: "owner_or_admin" } },
    ]);
    const result = await deferred.requestCatalogVideoSignedPlayback(VIDEO_A, { fetchImpl, getAccessToken: () => SESSION_TOKEN });
    assert.equal(result.ok, true);
    assert.equal(calls.length, 2);
    assert.equal("Authorization" in calls[0].init.headers, false);
    assert.equal(calls[1].init.headers.Authorization, `Bearer ${SESSION_TOKEN}`);

    const anonymousOnly = fakeFetch([{ status: 404, body: { error: "Video not found." } }]);
    const signedOut = await deferred.requestCatalogVideoSignedPlayback(VIDEO_A, { fetchImpl: anonymousOnly.fetchImpl, getAccessToken: () => "" });
    assert.deepEqual(signedOut, { ok: false, status: 404, error: "Video not found." });
    assert.equal(anonymousOnly.calls.length, 1);
}

// Signed URL request fails or returns empty: a failure result, never an empty "success", and no token retry for non-404.
{
    const serverError = fakeFetch([{ status: 500, body: { error: "Video playback URL could not be created." } }]);
    const failed = await deferred.requestCatalogVideoSignedPlayback(VIDEO_A, { fetchImpl: serverError.fetchImpl, getAccessToken: () => SESSION_TOKEN });
    assert.deepEqual(failed, { ok: false, status: 500, error: "Video playback URL could not be created." });
    assert.equal(serverError.calls.length, 1);

    const emptyUrl = fakeFetch([{ status: 200, body: { ok: true, signedUrl: "   " } }]);
    const empty = await deferred.requestCatalogVideoSignedPlayback(VIDEO_A, { fetchImpl: emptyUrl.fetchImpl });
    assert.equal(empty.ok, false);
    assert.equal(empty.status, 200);

    const notJson = fakeFetch([{ status: 502 }]);
    const badBody = await deferred.requestCatalogVideoSignedPlayback(VIDEO_A, { fetchImpl: notJson.fetchImpl });
    assert.deepEqual(badBody, { ok: false, status: 502, error: "unknown" });

    const offline = fakeFetch([new TypeError("Failed to fetch")]);
    const networkFailure = await deferred.requestCatalogVideoSignedPlayback(VIDEO_A, { fetchImpl: offline.fetchImpl });
    assert.deepEqual(networkFailure, { ok: false, status: 0, error: "Failed to fetch" });

    const noId = await deferred.requestCatalogVideoSignedPlayback("", { fetchImpl: fakeFetch([]).fetchImpl });
    assert.equal(noId.ok, false);

    const failedState = { videoId: VIDEO_A, status: "failed", url: "" };
    assert.deepEqual(deferred.selectSignedCatalogPlaybackForVideo(failedState, VIDEO_A), { status: "failed", url: "" });
}

// Rapid switching: a late signed URL for the previous video can never be applied to the current one.
{
    const tracker = deferred.createSignedPlaybackRequestTracker();
    let state = deferred.EMPTY_SIGNED_CATALOG_PLAYBACK;
    let activeVideoId = VIDEO_A;
    const responseA = deferredPromise();
    const responseB = deferredPromise();

    const startRequest = (videoId, response) => {
        const ticket = tracker.begin(videoId);
        return response.promise.then((signedUrl) => {
            if (!tracker.isLatest(ticket)) return "discarded";
            state = { videoId, status: "ready", url: signedUrl };
            return "applied";
        });
    };

    const pendingA = startRequest(VIDEO_A, responseA);
    assert.deepEqual(deferred.selectSignedCatalogPlaybackForVideo(state, VIDEO_A), { status: "pending", url: "" });

    activeVideoId = VIDEO_B;
    const pendingB = startRequest(VIDEO_B, responseB);

    responseB.resolve(SIGNED_B);
    assert.equal(await pendingB, "applied");
    responseA.resolve(SIGNED_A);
    assert.equal(await pendingA, "discarded");

    assert.deepEqual(deferred.selectSignedCatalogPlaybackForVideo(state, activeVideoId), { status: "ready", url: SIGNED_B });
    assert.deepEqual(deferred.selectSignedCatalogPlaybackForVideo(state, VIDEO_A), { status: "pending", url: "" });

    // Even a result recorded for A (e.g. before a switch) is never returned for B.
    const staleState = { videoId: VIDEO_A, status: "ready", url: SIGNED_A };
    assert.deepEqual(deferred.selectSignedCatalogPlaybackForVideo(staleState, VIDEO_B), { status: "pending", url: "" });
    assert.deepEqual(deferred.selectSignedCatalogPlaybackForVideo(staleState, ""), { status: "pending", url: "" });
}

/** Never settles and ignores the abort signal, like a socket held open by a dead server behind adb reverse. */
function hangingFetch() {
    const calls = [];
    const fetchImpl = (input, init) => {
        calls.push({ input, init });
        return new Promise(() => undefined);
    };
    return { fetchImpl, calls };
}

/** Rejects with AbortError when its signal aborts, as browser fetch does. */
function abortableFetch(gate) {
    const calls = [];
    const fetchImpl = (input, init) => {
        calls.push({ input, init });
        return new Promise((resolve, reject) => {
            init.signal.addEventListener("abort", () => reject(new DOMException("The operation was aborted.", "AbortError")), { once: true });
            gate.then((body) => resolve({ ok: true, status: 200, json: async () => body }));
        });
    };
    return { fetchImpl, calls };
}

function manualClock(start = 1_000_000) {
    let time = start;
    return { now: () => time, advance: (ms) => { time += ms; } };
}

// Timeout: a request that never answers ends as a timeout failure within the deadline; the default is 12 seconds.
{
    assert.equal(deferred.SIGNED_VIDEO_PLAYBACK_REQUEST_TIMEOUT_MS, 12_000);
    const { fetchImpl, calls } = hangingFetch();
    const started = Date.now();
    const result = await deferred.requestCatalogVideoSignedPlayback(VIDEO_A, { fetchImpl, timeoutMs: 30 });
    assert.ok(Date.now() - started < 2_000, "timeout resolves promptly");
    assert.deepEqual(result, { ok: false, status: 0, error: "signed playback request timed out", reason: "timeout" });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].init.signal.aborted, true, "the stalled fetch is aborted on timeout");

    // A response whose body never arrives is bounded by the same deadline.
    const stalledBody = await deferred.requestCatalogVideoSignedPlayback(VIDEO_A, {
        fetchImpl: async () => ({ ok: true, status: 200, json: () => new Promise(() => undefined) }),
        timeoutMs: 30,
    });
    assert.equal(stalledBody.reason, "timeout");

    // The anonymous 404 and the Bearer retry share one deadline.
    let attempt = 0;
    const retryHangs = await deferred.requestCatalogVideoSignedPlayback(VIDEO_A, {
        fetchImpl: () => {
            attempt += 1;
            return attempt === 1
                ? Promise.resolve({ ok: false, status: 404, json: async () => ({ error: "Video not found." }) })
                : new Promise(() => undefined);
        },
        getAccessToken: () => SESSION_TOKEN,
        timeoutMs: 30,
    });
    assert.equal(retryHangs.reason, "timeout");
    assert.equal(attempt, 2);
}

// Caller cancellation is reported as "aborted", distinct from a timeout, and never retried with a token.
{
    const gate = deferredPromise();
    const { fetchImpl, calls } = abortableFetch(gate.promise);
    const controller = new AbortController();
    const pending = deferred.requestCatalogVideoSignedPlayback(VIDEO_A, { fetchImpl, signal: controller.signal, getAccessToken: () => SESSION_TOKEN });
    controller.abort();
    assert.deepEqual(await pending, { ok: false, status: 0, error: "signed playback request aborted", reason: "aborted" });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].init.signal.aborted, true);

    const alreadyAborted = new AbortController();
    alreadyAborted.abort();
    const none = fakeFetch([]);
    const skipped = await deferred.requestCatalogVideoSignedPlayback(VIDEO_A, { fetchImpl: none.fetchImpl, signal: alreadyAborted.signal });
    assert.equal(skipped.reason, "aborted");
    assert.equal(none.calls.length, 0, "an already-aborted request is never sent");

    // A hanging fetch that ignores the signal still ends as "aborted", not "timeout".
    const hanging = hangingFetch();
    const cancel = new AbortController();
    const cancelled = deferred.requestCatalogVideoSignedPlayback(VIDEO_A, { fetchImpl: hanging.fetchImpl, signal: cancel.signal, timeoutMs: 5_000 });
    cancel.abort();
    assert.equal((await cancelled).reason, "aborted");

    // Ordinary failures carry no interruption reason; successes report the server's expiresIn.
    const ok = await deferred.requestCatalogVideoSignedPlayback(VIDEO_A, { fetchImpl: fakeFetch([{ status: 200, body: { signedUrl: SIGNED_A, expiresIn: 3600 } }]).fetchImpl });
    assert.deepEqual(ok, { ok: true, signedUrl: SIGNED_A, expiresInSeconds: 3600 });
    const http = await deferred.requestCatalogVideoSignedPlayback(VIDEO_A, { fetchImpl: fakeFetch([{ status: 500, body: { error: "x" } }]).fetchImpl });
    assert.equal("reason" in http, false);
}

// Cache: keyed by video ID, reused well inside the signed URL lifetime, dropped once the reuse window passes.
{
    const clock = manualClock();
    const cache = deferred.createSignedPlaybackUrlCache({ now: clock.now });
    cache.set(VIDEO_A, SIGNED_A, 3600);
    assert.equal(cache.get(VIDEO_A), SIGNED_A);
    assert.equal(cache.get(VIDEO_B), "", "one video's URL is never returned for another");
    assert.equal(cache.get(""), "");

    assert.equal(deferred.signedPlaybackCacheReuseMs(3600), 1_800_000);
    assert.ok(deferred.signedPlaybackCacheReuseMs(3600) < 3600 * 1000, "reuse window is below the real expiry");
    assert.equal(deferred.signedPlaybackCacheReuseMs(undefined), deferred.SIGNED_VIDEO_PLAYBACK_FALLBACK_TTL_SECONDS * 500);
    assert.equal(deferred.signedPlaybackCacheReuseMs(-5), deferred.signedPlaybackCacheReuseMs(undefined));

    clock.advance(1_800_000 - 1);
    assert.equal(cache.get(VIDEO_A), SIGNED_A);
    clock.advance(1);
    assert.equal(cache.get(VIDEO_A), "", "expired entry is not reused");
    assert.equal(cache.size, 0, "expired entry is removed");

    cache.set(VIDEO_A, "   ", 3600);
    cache.set("", SIGNED_A, 3600);
    assert.equal(cache.size, 0, "empty URLs and IDs are never cached");

    const small = deferred.createSignedPlaybackUrlCache({ now: clock.now, maxEntries: 2 });
    small.set("v1", "https://x.test/storage/v1/object/sign/1?token=1", 3600);
    small.set("v2", "https://x.test/storage/v1/object/sign/2?token=2", 3600);
    small.get("v1");
    small.set("v3", "https://x.test/storage/v1/object/sign/3?token=3", 3600);
    assert.equal(small.size, 2);
    assert.equal(small.get("v2"), "", "least recently used entry is evicted");
    assert.ok(small.get("v1"));
    assert.ok(small.get("v3"));
}

/** Mirrors the page effect: each run aborts the previous one and only non-superseded resolutions reach state. */
function effectHarness({ cache, tracker, request }) {
    let state = deferred.EMPTY_SIGNED_CATALOG_PLAYBACK;
    let controller = null;
    const run = (videoId) => {
        controller?.abort();
        const own = new AbortController();
        controller = own;
        return deferred.resolveSignedCatalogPlayback(videoId, { cache, tracker, signal: own.signal, request }).then((resolution) => {
            if (resolution.kind === "ready") state = { videoId, status: "ready", url: resolution.url };
            if (resolution.kind === "failed") state = { videoId, status: "failed", url: "" };
            return resolution;
        });
    };
    return { run, state: () => state };
}

// Switching while a request is pending: the previous request is aborted and its late answer is ignored.
{
    const gateA = deferredPromise();
    const gateB = deferredPromise();
    const requests = [];
    const harness = effectHarness({
        cache: deferred.createSignedPlaybackUrlCache(),
        tracker: deferred.createSignedPlaybackRequestTracker(),
        request: (videoId, signal) => {
            requests.push({ videoId, signal });
            const gate = videoId === VIDEO_A ? gateA : gateB;
            return deferred.requestCatalogVideoSignedPlayback(videoId, {
                fetchImpl: abortableFetch(gate.promise.then((url) => ({ signedUrl: url, expiresIn: 3600 }))).fetchImpl,
                signal,
            });
        },
    });
    const runA = harness.run(VIDEO_A);
    const runB = harness.run(VIDEO_B);
    assert.equal(requests[0].signal.aborted, true, "A's request is aborted when B is selected");
    assert.deepEqual(await runA, { kind: "superseded" });
    gateA.resolve(SIGNED_A);
    gateB.resolve(SIGNED_B);
    assert.deepEqual(await runB, { kind: "ready", videoId: VIDEO_B, url: SIGNED_B, fromCache: false });
    assert.deepEqual(deferred.selectSignedCatalogPlaybackForVideo(harness.state(), VIDEO_B), { status: "ready", url: SIGNED_B });
    assert.deepEqual(deferred.selectSignedCatalogPlaybackForVideo(harness.state(), VIDEO_A), { status: "pending", url: "" });
}

// Stale responses: a request that answers after a newer one started is ignored even if it was never aborted.
{
    const cache = deferred.createSignedPlaybackUrlCache();
    const tracker = deferred.createSignedPlaybackRequestTracker();
    const gateA = deferredPromise();
    const late = deferred.resolveSignedCatalogPlayback(VIDEO_A, { cache, tracker, request: () => gateA.promise });
    const current = deferred.resolveSignedCatalogPlayback(VIDEO_B, { cache, tracker, request: async () => ({ ok: true, signedUrl: SIGNED_B, expiresInSeconds: 3600 }) });
    assert.equal((await current).kind, "ready");
    gateA.resolve({ ok: true, signedUrl: SIGNED_A, expiresInSeconds: 3600 });
    assert.deepEqual(await late, { kind: "superseded" });
    assert.equal(cache.get(VIDEO_A), SIGNED_A, "the late URL is kept for its own video only");
    assert.equal(cache.get(VIDEO_B), SIGNED_B);
}

// A → B → A reuses A's still-valid signed URL without a new request; an expired entry is fetched again.
{
    const clock = manualClock();
    const cache = deferred.createSignedPlaybackUrlCache({ now: clock.now });
    const requested = [];
    const harness = effectHarness({
        cache,
        tracker: deferred.createSignedPlaybackRequestTracker(),
        request: async (videoId) => {
            requested.push(videoId);
            return { ok: true, signedUrl: videoId === VIDEO_A ? SIGNED_A : SIGNED_B, expiresInSeconds: 3600 };
        },
    });
    assert.equal((await harness.run(VIDEO_A)).fromCache, false);
    assert.equal((await harness.run(VIDEO_B)).fromCache, false);
    const backToA = await harness.run(VIDEO_A);
    assert.deepEqual(backToA, { kind: "ready", videoId: VIDEO_A, url: SIGNED_A, fromCache: true });
    assert.deepEqual(requested, [VIDEO_A, VIDEO_B]);
    assert.deepEqual(deferred.selectSignedCatalogPlaybackForVideo(harness.state(), VIDEO_A), { status: "ready", url: SIGNED_A });
    assert.deepEqual(deferred.selectSignedCatalogPlaybackForVideo(harness.state(), VIDEO_B), { status: "pending", url: "" });

    clock.advance(deferred.signedPlaybackCacheReuseMs(3600));
    assert.equal((await harness.run(VIDEO_B)).fromCache, false, "expired entry triggers a fresh request");
    assert.deepEqual(requested, [VIDEO_A, VIDEO_B, VIDEO_B]);
}

// Re-tapping: the active video restarts while pending or failed; a ready video and a newly selected one do not.
{
    assert.equal(deferred.shouldRestartSignedPlayback("pending", true), true);
    assert.equal(deferred.shouldRestartSignedPlayback("failed", true), true);
    assert.equal(deferred.shouldRestartSignedPlayback("failed", false), true);
    assert.equal(deferred.shouldRestartSignedPlayback("pending", false), false, "a newly selected video starts through its own effect run");
    assert.equal(deferred.shouldRestartSignedPlayback("ready", true), false);
    assert.equal(deferred.shouldRestartSignedPlayback("ready", false), false);

    // The restart aborts the hung attempt and the fresh one completes.
    let calls = 0;
    const harness = effectHarness({
        cache: deferred.createSignedPlaybackUrlCache(),
        tracker: deferred.createSignedPlaybackRequestTracker(),
        request: (videoId, signal) => {
            calls += 1;
            return calls === 1
                ? deferred.requestCatalogVideoSignedPlayback(videoId, { fetchImpl: hangingFetch().fetchImpl, signal, timeoutMs: 60_000 })
                : Promise.resolve({ ok: true, signedUrl: SIGNED_A, expiresInSeconds: 3600 });
        },
    });
    const hung = harness.run(VIDEO_A);
    const retried = harness.run(VIDEO_A);
    assert.deepEqual(await hung, { kind: "superseded" });
    assert.equal((await retried).kind, "ready");
    assert.equal(calls, 2);
}

// Error recovery: a timeout leaves pending as a failure, and the next attempt for the same video succeeds.
{
    let calls = 0;
    const harness = effectHarness({
        cache: deferred.createSignedPlaybackUrlCache(),
        tracker: deferred.createSignedPlaybackRequestTracker(),
        request: (videoId, signal) => {
            calls += 1;
            return calls === 1
                ? deferred.requestCatalogVideoSignedPlayback(videoId, { fetchImpl: hangingFetch().fetchImpl, signal, timeoutMs: 20 })
                : deferred.requestCatalogVideoSignedPlayback(videoId, { fetchImpl: fakeFetch([{ status: 200, body: { signedUrl: SIGNED_A, expiresIn: 3600 } }]).fetchImpl, signal });
        },
    });
    const timedOut = await harness.run(VIDEO_A);
    assert.deepEqual(timedOut, { kind: "failed", videoId: VIDEO_A, status: 0, error: "signed playback request timed out", timedOut: true });
    assert.deepEqual(deferred.selectSignedCatalogPlaybackForVideo(harness.state(), VIDEO_A), { status: "failed", url: "" });
    assert.equal(deferred.shouldRestartSignedPlayback("failed", true), true);
    const recovered = await harness.run(VIDEO_A);
    assert.equal(recovered.kind, "ready");
    assert.deepEqual(deferred.selectSignedCatalogPlaybackForVideo(harness.state(), VIDEO_A), { status: "ready", url: SIGNED_A });

    // A non-timeout server failure is a failure too, and is not cached.
    const cache = deferred.createSignedPlaybackUrlCache();
    const failed = await deferred.resolveSignedCatalogPlayback(VIDEO_B, {
        cache,
        tracker: deferred.createSignedPlaybackRequestTracker(),
        request: async () => ({ ok: false, status: 500, error: "Video playback URL could not be created." }),
    });
    assert.deepEqual(failed, { kind: "failed", videoId: VIDEO_B, status: 500, error: "Video playback URL could not be created.", timedOut: false });
    assert.equal(cache.size, 0);
}

// Logs never carry signed URLs or tokens.
{
    const payload = deferred.redactSignedUrlsForLog({
        selectedVideoId: VIDEO_A,
        finalVideoUrl: SIGNED_A,
        currentSrc: "https://other.example.test/video.mp4?token=abc",
        publicUrl: "https://cdn.example.test/video.mp4",
        readyState: 4,
        empty: "",
    });
    assert.equal(payload.finalVideoUrl, deferred.REDACTED_SIGNED_URL);
    assert.equal(payload.currentSrc, deferred.REDACTED_SIGNED_URL);
    assert.equal(payload.publicUrl, "https://cdn.example.test/video.mp4");
    assert.equal(payload.readyState, 4);
    assert.equal(payload.empty, "");
    assert.equal(JSON.stringify(payload).includes("synthetic-a"), false);
    assert.equal(deferred.isSignedStorageUrl(""), false);
}

// page.tsx wiring: deferred path never hands an empty URL to the probe, source sync, or play attempt.
{
    const root = join(dirname(fileURLToPath(import.meta.url)), "..");
    const page = readFileSync(join(root, "app/page.tsx"), "utf8");
    const playVideoStart = page.indexOf("    function playVideo(");
    assert.ok(playVideoStart > 0, "playVideo() present");
    const playVideoBody = page.slice(playVideoStart, page.indexOf("\n    }\n", page.indexOf("desktopActionFetch(`/api/videos/${encodeURIComponent(playableVideo.id)}`", playVideoStart)));

    assert.match(playVideoBody, /const playStart = planVideoPlayStart\(videoUrl, isDeferredSignedCatalogPlaybackEligible\(playableVideo, \{/);
    assert.match(playVideoBody, /isPodcastEpisode: Boolean\(podcastEpisode\)/);
    assert.match(playVideoBody, /if \(playStart\.kind === "missing-url"\) \{\n\s+console\.error\("\[video play\] missing playable URL:"/);
    assert.equal((playVideoBody.match(/logVideoPlaybackProbe\(/g) || []).length, 1);
    assert.match(playVideoBody, /else \{\n\s+deferredSignedPlaybackVideoIdRef\.current = "";\n\s+void logVideoPlaybackProbe\(playableVideo, videoUrl, sourceSection\);/);
    assert.match(playVideoBody, /&& !deferToSignedPlayback\n\s+&& shouldBlockMobileVideoPlayback\(videoUrl, nextActiveVideo\)/);
    assert.match(playVideoBody, /if \(mainVideo && !deferToSignedPlayback\) \{/);
    const guardedBlock = playVideoBody.slice(playVideoBody.indexOf("if (mainVideo && !deferToSignedPlayback) {"));
    assert.ok(guardedBlock.indexOf("syncSharedVideoElementSource(mainVideo, videoUrl)") > 0);
    assert.ok(guardedBlock.indexOf("playVisibleVideo(\"playVideo\"") > 0);
    assert.equal((playVideoBody.match(/syncSharedVideoElementSource\(/g) || []).length, 1);
    assert.match(playVideoBody, /setActiveVideo\(nextActiveVideo\);/);
    assert.match(playVideoBody, /setVideoAutoplayRequestId\(playableVideo\.id\);/);

    assert.match(page, /const activeVideoSignedPlayback = selectSignedCatalogPlaybackForVideo\(signedCatalogPlayback, activeVideo\?\.id \|\| ""\);/);
    assert.match(page, /: \(activeVideoSignedPlayback\.url \|\| forcedQueuePlayableUrl \|\| getVideoPlaybackUrl\(activeVideo\)\);/);
    const effectStart = page.indexOf("const controller = new AbortController();");
    assert.ok(effectStart > 0, "signed playback effect owns an AbortController");
    const effect = page.slice(effectStart, page.indexOf("}, [activeVideo?.id, currentPodcastEpisode?.episodeType, signedCatalogPlaybackRetry", effectStart));
    assert.match(effect, /const resolution = await resolveSignedCatalogPlayback\(videoId, \{\n\s+cache: signedPlaybackUrlCache,\n\s+tracker: signedPlaybackRequestTracker,\n\s+signal: controller\.signal,/);
    assert.match(effect, /request: \(id, signal\) => fetchCatalogVideoSignedPlayback\(id, \(\) => String\(authSessionRef\.current\?\.access_token \|\| ""\), signal\),/);
    assert.match(effect, /if \(resolution\.kind === "superseded"\) \{\n\s+return;\n\s+\}/);
    assert.match(effect, /setSignedCatalogPlayback\(\{ videoId, status: "failed", url: "" \}\);/);
    assert.match(effect, /if \(requestedByUser\) \{\n\s+reportSignedPlaybackFailure\(videoId, resolution\.status\);/);
    assert.match(effect, /setSignedCatalogPlayback\(\{ videoId, status: "ready", url: resolution\.url \}\);/);
    assert.match(effect, /return \(\) => \{\n\s+controller\.abort\(\);\n\s+\};/);
    assert.equal(/console\.[a-z]+\(/.test(effect), false, "signed playback effect does not log");
    assert.match(page, /const \[signedPlaybackUrlCache\] = useState\(\(\) => createSignedPlaybackUrlCache\(\)\);/);
    assert.match(page, /const reportSignedPlaybackFailure = useEffectEvent\(/);
    assert.match(page, /showToast\(SIGNED_VIDEO_PLAYBACK_UNAVAILABLE_MESSAGE, "error"\);/);
    assert.match(page, /\}, \[activeVideo\?\.id, currentPodcastEpisode\?\.episodeType, signedCatalogPlaybackRetry, signedPlaybackRequestTracker, signedPlaybackUrlCache\]\);/);
    assert.match(page, /const result = await requestCatalogVideoSignedPlayback\(videoId, \{ getAccessToken, signal \}\);\n\s+if \(!result\.ok && result\.reason !== "aborted"\) \{/);
    assert.match(playVideoBody, /if \(shouldRestartSignedPlayback\(signedPlayback\.status, activeVideo\?\.id === playableVideo\.id\)\) \{\n\s+setSignedCatalogPlayback\(\{ videoId: playableVideo\.id, status: "pending", url: "" \}\);\n\s+setSignedCatalogPlaybackRetry\(\(previous\) => previous \+ 1\);/);
    // Podcast video keeps its own URL and never enters the signed catalog effect.
    assert.match(page, /if \(!isSignedCatalogVideoPlaybackClientEnabled\(\) \|\| !videoId \|\| currentPodcastEpisode\?\.episodeType === "video"\) \{\n\s+return;\n\s+\}\n\s+const controller = new AbortController\(\);/);
    assert.match(page, /const activeVideoPlaybackUrl = currentPodcastEpisode\?\.episodeType === "video" && podcastPlayableUrl\n\s+\? podcastPlayableUrl/);
    assert.match(page, /if \(!video \|\| !activeVideo \|\| videoAutoplayRequestId !== activeVideo\.id\)\n\s+return;\n\s+if \(!activeVideoPlaybackUrl\)\n\s+return;/);
    assert.match(page, /const showVideoElement = Boolean\(activeVideoPlaybackUrl\)/);
    assert.equal(page.includes("fetchStagingCatalogVideoSignedPlaybackUrl"), false);

    assert.match(page, /console\.log\(`\[mobile video\] \$\{label\}`, redactSignedUrlsForLog\(consolePayload\)\);/);
    assert.match(page, /console\.log\(`\[visible-video \$\{action\}\]`, redactSignedUrlsForLog\(\{/);
    assert.match(page, /console\.log\("\[video playback probe\]", redactSignedUrlsForLog\(\{/);
    assert.equal(/console\.[a-z]+\([^)]*access_token/.test(page), false);
}

console.log("video-deferred-signed-playback.test.mjs PASS");
