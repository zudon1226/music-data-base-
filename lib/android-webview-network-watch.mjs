/**
 * Staging-only Android WebView network watch for device tests (10S.57).
 * Attaches to the debug app's WebView DevTools socket over adb and classifies every
 * request origin against the staging allowlist. Records origins only (scheme, host,
 * port) — never paths, queries, headers, bodies, or adb device identifiers.
 */
import {
    DEFAULT_STAGING_PORT,
    PRODUCTION_SITE_MARKERS,
    PRODUCTION_SUPABASE_PROJECT_REF,
    STAGING_SUPABASE_PROJECT_REF,
} from "./android-staging-isolation.mjs";

export const ANDROID_APP_ID = "com.digitalmusicdatabase.app";
/** Debug builds install as this ID (android/app/build.gradle); the Play build keeps ANDROID_APP_ID. */
export const STAGING_DEBUG_APP_ID = `${ANDROID_APP_ID}.staging`;
export const WEBVIEW_DEVTOOLS_SOCKET_PREFIX = "webview_devtools_remote_";
export const DEFAULT_DEVTOOLS_LOCAL_PORT = 9333;
export const WATCHED_TARGET_TYPES = new Set(["page", "iframe", "service_worker", "worker", "shared_worker"]);
export const IGNORED_SCHEMES = new Set(["blob:", "data:", "about:", "javascript:", "chrome-error:", "devtools:"]);
/**
 * Android WebView serves its built-in default <video> poster in-process as
 * `android-webview-video-poster:default_video_poster/<n>`. Only that opaque, host-less form is ignored;
 * the same scheme with a host or port is classified like any other request and stops.
 */
export const WEBVIEW_INTERNAL_OPAQUE_SCHEMES = new Set(["android-webview-video-poster:"]);

export const EXIT_OK = 0;
export const EXIT_PRECONDITION = 2;
export const EXIT_VIOLATION = 3;
export const EXIT_VISIBILITY_LOST = 4;

/** Stop categories, checked in order after the allowlist. Suffix match on hostname. */
export const STOP_CATEGORIES = [
    { category: "production", suffixes: [`${PRODUCTION_SUPABASE_PROJECT_REF}.supabase.co`, ...PRODUCTION_SITE_MARKERS] },
    { category: "vercel", suffixes: ["vercel.app", "vercel.com", "vercel-insights.com", "vercel-scripts.com", "nextjs.org"] },
    { category: "stripe", suffixes: ["stripe.com", "stripe.network", "stripecdn.com"] },
    {
        category: "email",
        suffixes: ["resend.com", "resend.dev", "sendgrid.com", "sendgrid.net", "postmarkapp.com", "mailgun.net", "mailgun.org", "amazonses.com", "mailchimp.com", "mandrillapp.com", "sparkpostmail.com"],
    },
    {
        category: "push",
        suffixes: ["fcm.googleapis.com", "firebaseinstallations.googleapis.com", "fcmregistrations.googleapis.com", "onesignal.com", "push.apple.com"],
    },
];

export function stagingNetworkPolicy(port = DEFAULT_STAGING_PORT) {
    return {
        allow: [
            { schemes: ["http:", "ws:"], hosts: ["localhost", "127.0.0.1"], port: String(port) },
            {
                schemes: ["https:", "wss:"],
                hosts: [`${STAGING_SUPABASE_PROJECT_REF}.supabase.co`, `${STAGING_SUPABASE_PROJECT_REF}.storage.supabase.co`],
                port: "",
            },
        ],
    };
}

function hostMatchesSuffix(hostname, suffix) {
    return hostname === suffix || hostname.endsWith(`.${suffix}`);
}

/** Origin only; paths and queries (signed URLs, tokens) are never returned. */
export function describeOrigin(url) {
    return `${url.protocol}//${url.hostname}${url.port ? `:${url.port}` : ""}`;
}

export function classifyRequestUrl(rawUrl, policy = stagingNetworkPolicy()) {
    let url;
    try {
        url = new URL(String(rawUrl));
    } catch {
        return { verdict: "stop", category: "unparseable", origin: "(unparseable URL)" };
    }
    if (IGNORED_SCHEMES.has(url.protocol)) {
        return { verdict: "ignore", category: "local-scheme", origin: url.protocol };
    }
    if (WEBVIEW_INTERNAL_OPAQUE_SCHEMES.has(url.protocol) && !url.host) {
        return { verdict: "ignore", category: "webview-internal", origin: url.protocol };
    }
    const hostname = url.hostname.toLowerCase();
    const origin = describeOrigin(url);
    const allowed = policy.allow.some(
        (rule) => rule.schemes.includes(url.protocol) && rule.hosts.includes(hostname) && url.port === rule.port,
    );
    if (allowed) {
        return { verdict: "allow", category: "allowlist", origin };
    }
    const hit = STOP_CATEGORIES.find(({ suffixes }) => suffixes.some((s) => hostMatchesSuffix(hostname, s)));
    return { verdict: "stop", category: hit ? hit.category : "unexpected", origin };
}

/** Parses `adb shell cat /proc/net/unix` for WebView DevTools abstract sockets. */
export function parseDevtoolsSockets(procNetUnixText) {
    const found = new Map();
    const pattern = new RegExp(`@(${WEBVIEW_DEVTOOLS_SOCKET_PREFIX}(\\d+))\\s*$`);
    for (const line of String(procNetUnixText).split(/\r?\n/)) {
        const match = line.trim().match(pattern);
        if (match) found.set(match[1], { name: match[1], pid: match[2] });
    }
    return [...found.values()];
}

export function createNetworkWatch(policy = stagingNetworkPolicy()) {
    const origins = new Map();
    const violations = [];

    function record(rawUrl, resourceType, targetType) {
        const result = classifyRequestUrl(rawUrl, policy);
        if (result.verdict === "ignore") return { ...result, firstSeen: false };
        const key = `${result.verdict}|${result.origin}`;
        const entry = origins.get(key);
        const firstSeen = !entry;
        if (entry) {
            entry.count += 1;
            entry.types.add(resourceType);
        } else {
            origins.set(key, { ...result, count: 1, types: new Set([resourceType]), targetType });
        }
        if (result.verdict === "stop") violations.push({ ...result, resourceType, targetType });
        return { ...result, firstSeen };
    }

    function handleCdpMessage(message, targetType) {
        const { method, params } = message ?? {};
        if (method === "Network.requestWillBeSent" && params?.request?.url) {
            return record(params.request.url, params.type || "Other", targetType);
        }
        if (method === "Network.webSocketCreated" && params?.url) {
            return record(params.url, "WebSocket", targetType);
        }
        return null;
    }

    function summary() {
        return [...origins.values()].map(({ verdict, category, origin, count, types }) => ({
            verdict,
            category,
            origin,
            count,
            types: [...types].sort(),
        }));
    }

    return { handleCdpMessage, summary, violations };
}

function adbOk(result) {
    return result && result.status === 0;
}

/**
 * Locates the debug app's WebView DevTools socket. Issues never include adb output,
 * which can contain device serials.
 */
export function locateAppDevtoolsSocket(runAdb, appId = STAGING_DEBUG_APP_ID) {
    const state = runAdb(["get-state"]);
    if (!adbOk(state) || String(state.stdout).trim() !== "device") {
        return { ok: false, issue: "adb has no single authorized device (connect one device, accept the USB debugging prompt, or set ANDROID_SERIAL)" };
    }
    const pidof = runAdb(["shell", "pidof", appId]);
    const pids = adbOk(pidof) ? String(pidof.stdout).trim().split(/\s+/).filter((p) => /^\d+$/.test(p)) : [];
    if (pids.length !== 1) {
        return { ok: false, issue: `${appId} is not running as a single process (start the app first)` };
    }
    const unix = runAdb(["shell", "cat", "/proc/net/unix"]);
    if (!adbOk(unix)) {
        return { ok: false, issue: "could not read the device socket table" };
    }
    const socket = parseDevtoolsSockets(unix.stdout).find((s) => s.pid === pids[0]);
    if (!socket) {
        return { ok: false, issue: `no WebView DevTools socket for ${appId} (debug build required; release builds disable WebView debugging)` };
    }
    return { ok: true, socket, pid: pids[0] };
}

function loopbackDebuggerUrl(target, localPort) {
    const parsed = new URL(target.webSocketDebuggerUrl);
    return `ws://127.0.0.1:${localPort}${parsed.pathname}`;
}

function formatSummary(summary, log) {
    log("");
    log("Network watch summary (origins only):");
    if (summary.length === 0) log("  (no requests observed)");
    for (const row of summary) {
        log(`  ${row.verdict.toUpperCase().padEnd(5)} ${row.origin}  category=${row.category} count=${row.count} types=${row.types.join(",")}`);
    }
}

export async function runNetworkWatch({
    runAdb,
    fetchTargets,
    WebSocketImpl = globalThis.WebSocket,
    log = console.log,
    policy = stagingNetworkPolicy(),
    appId = STAGING_DEBUG_APP_ID,
    localPort = DEFAULT_DEVTOOLS_LOCAL_PORT,
    reload = true,
    forceStopOnViolation = true,
    pollMs = 1500,
    maxPollFailures = 4,
    signal,
}) {
    if (appId !== STAGING_DEBUG_APP_ID) {
        log(`PRECONDITION  only the staging debug app (${STAGING_DEBUG_APP_ID}) may be watched`);
        return { exitCode: EXIT_PRECONDITION, summary: [], violations: [] };
    }
    const located = locateAppDevtoolsSocket(runAdb, appId);
    if (!located.ok) {
        log(`PRECONDITION  ${located.issue}`);
        return { exitCode: EXIT_PRECONDITION, summary: [], violations: [] };
    }
    const forward = runAdb(["forward", `tcp:${localPort}`, `localabstract:${located.socket.name}`]);
    if (!adbOk(forward)) {
        log(`PRECONDITION  could not forward tcp:${localPort} to the WebView DevTools socket`);
        return { exitCode: EXIT_PRECONDITION, summary: [], violations: [] };
    }
    log(`Attached to ${appId} WebView DevTools via tcp:${localPort}. Allowlist:`);
    for (const rule of policy.allow) {
        for (const host of rule.hosts) log(`  ${rule.schemes.join("/")} ${host}${rule.port ? `:${rule.port}` : ""}`);
    }

    const watch = createNetworkWatch(policy);
    const sockets = new Map();
    let reloaded = !reload;
    let pollFailures = 0;
    let timer = null;
    let finished = false;
    let resolveDone;
    const done = new Promise((resolve) => {
        resolveDone = resolve;
    });

    function finish(exitCode) {
        if (finished) return;
        finished = true;
        if (timer) clearInterval(timer);
        signal?.removeEventListener?.("abort", onAbort);
        for (const ws of sockets.values()) {
            try {
                ws.close();
            } catch {
                // already closed
            }
        }
        runAdb(["forward", "--remove", `tcp:${localPort}`]);
        const summary = watch.summary();
        formatSummary(summary, log);
        log(`NETWORK_WATCH_RESULT=${exitCode === EXIT_OK ? "PASS" : exitCode === EXIT_VIOLATION ? "STOP" : "INCOMPLETE"}`);
        resolveDone({ exitCode, summary, violations: [...watch.violations] });
    }

    function onViolation(result, targetType) {
        log(`STOP   ${result.origin}  category=${result.category} target=${targetType}`);
        if (forceStopOnViolation) {
            runAdb(["shell", "am", "force-stop", appId]);
            log(`STOP   ${appId} force-stopped. Ctrl+C cap run and the staging launcher, then run cleanup.`);
        }
        finish(EXIT_VIOLATION);
    }

    function attach(target) {
        const ws = new WebSocketImpl(loopbackDebuggerUrl(target, localPort));
        sockets.set(target.id, ws);
        let nextId = 1;
        const send = (method, params = {}) => ws.send(JSON.stringify({ id: nextId++, method, params }));
        const isReloadTarget = target.type === "page" && !reloaded;
        if (isReloadTarget) reloaded = true;
        ws.addEventListener("open", () => {
            send("Network.enable");
            if (isReloadTarget) send("Page.reload", { ignoreCache: true });
            log(`watch  attached ${target.type}${isReloadTarget ? " (reloading to capture the initial load)" : ""}`);
        });
        ws.addEventListener("message", (event) => {
            if (finished) return;
            let message;
            try {
                message = JSON.parse(String(event.data));
            } catch {
                return;
            }
            const result = watch.handleCdpMessage(message, target.type);
            if (!result) return;
            if (result.verdict === "stop") {
                onViolation(result, target.type);
            } else if (result.firstSeen) {
                log(`ALLOW  ${result.origin}  target=${target.type}`);
            }
        });
        ws.addEventListener("close", () => {
            if (sockets.get(target.id) === ws) sockets.delete(target.id);
        });
        ws.addEventListener("error", () => {});
    }

    async function poll() {
        if (finished) return;
        let targets;
        try {
            targets = await fetchTargets(localPort);
            pollFailures = 0;
        } catch {
            pollFailures += 1;
            if (pollFailures >= maxPollFailures) {
                log("VISIBILITY LOST  DevTools endpoint unreachable (app closed or restarted). Pause testing and restart the watch.");
                finish(EXIT_VISIBILITY_LOST);
            }
            return;
        }
        if (finished) return;
        for (const target of Array.isArray(targets) ? targets : []) {
            if (!WATCHED_TARGET_TYPES.has(target?.type) || !target.webSocketDebuggerUrl || sockets.has(target.id)) continue;
            attach(target);
        }
    }

    function onAbort() {
        finish(watch.violations.length ? EXIT_VIOLATION : EXIT_OK);
    }

    if (signal?.aborted) {
        onAbort();
        return done;
    }
    signal?.addEventListener?.("abort", onAbort);
    await poll();
    if (!finished) timer = setInterval(poll, pollMs);
    return done;
}
