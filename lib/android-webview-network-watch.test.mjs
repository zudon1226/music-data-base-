/**
 * Offline tests for the staging WebView network watch (10S.57).
 * Uses fake adb and fake DevTools WebSockets; no device or network access.
 *
 *   node lib/android-webview-network-watch.test.mjs
 */
import assert from "node:assert/strict";

import {
    ANDROID_APP_ID,
    STAGING_DEBUG_APP_ID,
    EXIT_OK,
    EXIT_PRECONDITION,
    EXIT_VIOLATION,
    EXIT_VISIBILITY_LOST,
    classifyRequestUrl,
    createNetworkWatch,
    describeOrigin,
    locateAppDevtoolsSocket,
    parseDevtoolsSockets,
    runNetworkWatch,
    stagingNetworkPolicy,
} from "./android-webview-network-watch.mjs";

const STAGING = "jzlegcbotqfzevtczwhx";
const PROD = "aehuszoadgqtbkxsliyy";
const FAKE_SERIAL = "R5FAKESERIAL123";
let failures = 0;

async function test(name, fn) {
    try {
        await fn();
        console.log(`PASS  ${name}`);
    } catch (error) {
        failures += 1;
        console.log(`FAIL  ${name}\n      ${error.message}`);
    }
}

const policy = stagingNetworkPolicy(3010);

await test("allowlist origins are allowed", () => {
    for (const url of [
        "http://localhost:3010/",
        "http://localhost:3010/_next/static/chunk.js",
        "ws://localhost:3010/_next/webpack-hmr",
        "http://127.0.0.1:3010/api/health",
        `https://${STAGING}.supabase.co/auth/v1/token?grant_type=password`,
        `https://${STAGING}.supabase.co:443/rest/v1/songs?select=*`,
        `wss://${STAGING}.supabase.co/realtime/v1/websocket?apikey=abc`,
        `https://${STAGING}.storage.supabase.co/storage/v1/object/sign/songs/a.mp3?token=xyz`,
        `HTTPS://${STAGING.toUpperCase()}.SUPABASE.CO/rest/v1/x`,
    ]) {
        assert.equal(classifyRequestUrl(url, policy).verdict, "allow", url);
    }
});

await test("local-only schemes are ignored, not allowed or stopped", () => {
    for (const url of ["blob:http://localhost:3010/5f0c", "data:audio/mpeg;base64,AAAA", "about:blank"]) {
        assert.equal(classifyRequestUrl(url, policy).verdict, "ignore", url);
    }
});

await test("WebView's built-in video poster is ignored only in its opaque, host-less form", () => {
    for (const url of [
        "android-webview-video-poster:default_video_poster/123",
        "android-webview-video-poster:default_video_poster/-4611686018427387904",
        "ANDROID-WEBVIEW-VIDEO-POSTER:default_video_poster/7",
        "android-webview-video-poster:",
    ]) {
        const result = classifyRequestUrl(url, policy);
        assert.equal(result.verdict, "ignore", url);
        assert.equal(result.category, "webview-internal", url);
        assert.equal(result.origin, "android-webview-video-poster:", url);
    }
    const watch = createNetworkWatch(policy);
    watch.handleCdpMessage({ method: "Network.requestWillBeSent", params: { request: { url: "android-webview-video-poster:default_video_poster/1" }, type: "Image" } }, "page");
    assert.equal(watch.violations.length, 0);
    assert.deepEqual(watch.summary(), [], "ignored requests are not counted as allowed origins");
});

await test("the poster exception does not weaken any stop rule", () => {
    const cases = [
        ["android-webview-video-poster://www.digitalmusicdatabase.com/x", "production"],
        [`android-webview-video-poster://${PROD}.supabase.co/rest/v1/x`, "production"],
        ["android-webview-video-poster://otherprojectref1234.supabase.co/", "unexpected"],
        ["android-webview-video-poster://js.stripe.com/v3", "stripe"],
        ["android-webview-video-poster://www.google-analytics.com/collect", "unexpected"],
        ["android-webview-video-poster://localhost:3010/", "unexpected"],
        ["android-webview-video-poster://127.0.0.1:3000/", "unexpected"],
        ["android-webview-video-poster://default_video_poster/1", "unexpected"],
        ["https://android-webview-video-poster.example.com/", "unexpected"],
        ["https://android-webview-video-poster:default_video_poster@evil.example/", "unexpected"],
        ["android-webview-video-poster-x:default_video_poster/1", "unexpected"],
        ["webview-video-poster:default_video_poster/1", "unexpected"],
        ["https://www.digitalmusicdatabase.com/android-webview-video-poster:default_video_poster/1", "production"],
        ["https://images.unsplash.com/photo-1", "unexpected"],
        ["https://www.googletagmanager.com/gtag/js", "unexpected"],
        ["https://js.stripe.com/v3", "stripe"],
        [`https://${PROD}.supabase.co/storage/v1/object/sign/videos/a.mp4?token=x`, "production"],
        ["http://localhost:3000/", "unexpected"],
        ["http://localhost:3011/", "unexpected"],
    ];
    for (const [url, category] of cases) {
        const result = classifyRequestUrl(url, policy);
        assert.equal(result.verdict, "stop", url);
        assert.equal(result.category, category, url);
    }
    for (const url of ["blob:http://localhost:3010/5f0c", "data:audio/mpeg;base64,AAAA", "about:blank"]) {
        assert.equal(classifyRequestUrl(url, policy).category, "local-scheme", url);
    }
    assert.equal(classifyRequestUrl(`https://${STAGING}.supabase.co/rest/v1/x`, policy).verdict, "allow");
});

await test("stop categories are labelled", () => {
    const cases = [
        ["https://www.digitalmusicdatabase.com/", "production"],
        ["https://digitalmusicdatabase.com/api/x", "production"],
        [`https://${PROD}.supabase.co/auth/v1/user`, "production"],
        [`wss://${PROD}.supabase.co/realtime/v1/websocket`, "production"],
        ["https://music-data-base.vercel.app/", "production"],
        ["https://preview-abc.vercel.app/", "vercel"],
        ["https://telemetry.nextjs.org/api/v1/record", "vercel"],
        ["https://vercel.com/", "vercel"],
        ["https://js.stripe.com/v3", "stripe"],
        ["https://checkout.stripe.com/c/pay", "stripe"],
        ["https://m.stripe.network/inner.html", "stripe"],
        ["https://api.resend.com/emails", "email"],
        ["https://api.sendgrid.com/v3/mail/send", "email"],
        ["https://fcm.googleapis.com/fcm/send", "push"],
        ["https://onesignal.com/api/v1/notifications", "push"],
    ];
    for (const [url, category] of cases) {
        const result = classifyRequestUrl(url, policy);
        assert.equal(result.verdict, "stop", url);
        assert.equal(result.category, category, url);
    }
});

await test("near-misses of the allowlist stop as unexpected", () => {
    for (const url of [
        "https://example.com/",
        "https://fonts.googleapis.com/css",
        "http://localhost:3000/",
        "http://localhost/",
        "https://localhost:3010/",
        "http://10.0.2.2:3010/",
        `http://${STAGING}.supabase.co/rest/v1/x`,
        `https://${STAGING}.supabase.co:8443/rest/v1/x`,
        "https://otherprojectref1234.supabase.co/rest/v1/x",
        `https://${STAGING}.supabase.co.evil.example/`,
        `https://evil-${STAGING}.supabase.co/`,
    ]) {
        const result = classifyRequestUrl(url, policy);
        assert.equal(result.verdict, "stop", url);
        assert.equal(result.category, "unexpected", url);
    }
    assert.equal(classifyRequestUrl("not a url", policy).category, "unparseable");
});

await test("staging port is configurable and exact", () => {
    const other = stagingNetworkPolicy(3020);
    assert.equal(classifyRequestUrl("http://localhost:3020/", other).verdict, "allow");
    assert.equal(classifyRequestUrl("http://localhost:3010/", other).verdict, "stop");
});

await test("origins never include paths, queries, or credentials", () => {
    const url = new URL(`https://user:pass@${STAGING}.storage.supabase.co/storage/v1/object/sign/a.mp3?token=SECRET#frag`);
    const origin = describeOrigin(url);
    assert.equal(origin, `https://${STAGING}.storage.supabase.co`);
    const result = classifyRequestUrl(`https://js.stripe.com/v3/secret-path?key=pk_live_SECRET`, policy);
    assert.doesNotMatch(JSON.stringify(result), /SECRET|secret-path|pk_live/);
});

await test("DevTools sockets are parsed from /proc/net/unix", () => {
    const text = [
        "Num       RefCount Protocol Flags    Type St Inode Path",
        "0000000000000000: 00000002 00000000 00010000 0001 01 123 @chrome_devtools_remote",
        "0000000000000000: 00000002 00000000 00010000 0001 01 124 @webview_devtools_remote_4242",
        "0000000000000000: 00000002 00000000 00010000 0001 01 125 @webview_devtools_remote_5151",
        "0000000000000000: 00000002 00000000 00010000 0001 01 126 @webview_devtools_remote_4242",
        "0000000000000000: 00000002 00000000 00010000 0001 01 127 /dev/socket/zygote",
    ].join("\n");
    assert.deepEqual(parseDevtoolsSockets(text), [
        { name: "webview_devtools_remote_4242", pid: "4242" },
        { name: "webview_devtools_remote_5151", pid: "5151" },
    ]);
});

await test("watch counts origins and records violations", () => {
    const watch = createNetworkWatch(policy);
    const req = (url, type = "Fetch") => ({ method: "Network.requestWillBeSent", params: { request: { url }, type } });
    assert.equal(watch.handleCdpMessage(req("http://localhost:3010/a", "Document"), "page").firstSeen, true);
    assert.equal(watch.handleCdpMessage(req("http://localhost:3010/b", "Script"), "page").firstSeen, false);
    assert.equal(watch.handleCdpMessage(req("blob:http://localhost:3010/x"), "page").verdict, "ignore");
    assert.equal(watch.handleCdpMessage({ method: "Network.webSocketCreated", params: { url: "ws://localhost:3010/_next/webpack-hmr" } }, "page").verdict, "allow");
    assert.equal(watch.handleCdpMessage({ method: "Network.responseReceived", params: {} }, "page"), null);
    watch.handleCdpMessage(req("https://js.stripe.com/v3"), "page");
    const summary = watch.summary();
    const local = summary.find((row) => row.origin === "http://localhost:3010");
    assert.equal(local.count, 2);
    assert.deepEqual(local.types, ["Document", "Script"]);
    assert.equal(watch.violations.length, 1);
    assert.equal(watch.violations[0].category, "stripe");
});

// ---------- runtime with fakes ----------

function makeAdb({ state = "device", pid = "4242", socketPid = pid, forwardOk = true } = {}) {
    const calls = [];
    const runAdb = (args) => {
        calls.push(args);
        const key = args.join(" ");
        if (key === "get-state") {
            return state === "device"
                ? { status: 0, stdout: "device\n", stderr: "" }
                : { status: 1, stdout: "", stderr: `error: device '${FAKE_SERIAL}' not found` };
        }
        if (key === `shell pidof ${STAGING_DEBUG_APP_ID}`) return pid ? { status: 0, stdout: `${pid}\n` } : { status: 1, stdout: "" };
        if (key === "shell cat /proc/net/unix") {
            return { status: 0, stdout: `0: 00000002 0 10000 0001 01 1 @webview_devtools_remote_${socketPid}\n` };
        }
        if (args[0] === "forward" && args[1] !== "--remove") return { status: forwardOk ? 0 : 1, stdout: "" };
        return { status: 0, stdout: "" };
    };
    return { runAdb, calls };
}

function makeFakeWebSocket(scripts) {
    const instances = [];
    class FakeWebSocket {
        constructor(url) {
            this.url = url;
            this.sent = [];
            this.listeners = {};
            this.closed = false;
            instances.push(this);
            queueMicrotask(() => {
                this.emit("open", {});
                const id = url.split("/").pop();
                for (const message of scripts[id] ?? []) this.emit("message", { data: JSON.stringify(message) });
            });
        }
        addEventListener(type, fn) {
            (this.listeners[type] ??= []).push(fn);
        }
        emit(type, event) {
            for (const fn of this.listeners[type] ?? []) fn(event);
        }
        send(data) {
            this.sent.push(JSON.parse(data));
        }
        close() {
            this.closed = true;
        }
    }
    return { FakeWebSocket, instances };
}

const pageTarget = { id: "P1", type: "page", url: "http://localhost:3010/secret-page?x=1", webSocketDebuggerUrl: "ws://localhost/devtools/page/P1" };
const swTarget = { id: "SW1", type: "service_worker", url: "http://localhost:3010/sw.js", webSocketDebuggerUrl: "ws://localhost/devtools/page/SW1" };
const otherTarget = { id: "X1", type: "other", webSocketDebuggerUrl: "ws://localhost/devtools/page/X1" };
const req = (url, type = "Fetch") => ({ method: "Network.requestWillBeSent", params: { request: { url }, type } });
const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

await test("runtime: allowlist-only session passes and cleans up", async () => {
    const { runAdb, calls } = makeAdb();
    const { FakeWebSocket, instances } = makeFakeWebSocket({
        P1: [req("http://localhost:3010/secret-page?x=1", "Document"), req(`https://${STAGING}.supabase.co/auth/v1/token?grant_type=password`), { id: 1, result: {} }],
        SW1: [req("http://localhost:3010/_next/data.json")],
    });
    const logs = [];
    const controller = new AbortController();
    const running = runNetworkWatch({
        runAdb,
        fetchTargets: async () => [pageTarget, swTarget, otherTarget],
        WebSocketImpl: FakeWebSocket,
        log: (line) => logs.push(line),
        localPort: 9333,
        pollMs: 5,
        signal: controller.signal,
    });
    await tick();
    controller.abort();
    const result = await running;
    assert.equal(result.exitCode, EXIT_OK);
    assert.equal(instances.length, 2, "page + service worker only");
    assert.ok(instances.every((ws) => ws.url.startsWith("ws://127.0.0.1:9333/devtools/page/")));
    const page = instances.find((ws) => ws.url.endsWith("/P1"));
    const sw = instances.find((ws) => ws.url.endsWith("/SW1"));
    assert.deepEqual(page.sent.map((m) => m.method), ["Network.enable", "Page.reload"]);
    assert.deepEqual(sw.sent.map((m) => m.method), ["Network.enable"]);
    assert.ok(instances.every((ws) => ws.closed));
    assert.ok(calls.some((a) => a.join(" ") === "forward tcp:9333 localabstract:webview_devtools_remote_4242"));
    assert.ok(calls.some((a) => a.join(" ") === "forward --remove tcp:9333"));
    assert.ok(!calls.some((a) => a.includes("force-stop")));
    const output = logs.join("\n");
    assert.match(output, /NETWORK_WATCH_RESULT=PASS/);
    assert.match(output, new RegExp(`ALLOW  https://${STAGING}\\.supabase\\.co`));
    assert.doesNotMatch(output, /secret-page|grant_type|token|x=1/);
});

await test("runtime: --no-reload does not reload the page", async () => {
    const { runAdb } = makeAdb();
    const { FakeWebSocket, instances } = makeFakeWebSocket({});
    const controller = new AbortController();
    const running = runNetworkWatch({ runAdb, fetchTargets: async () => [pageTarget], WebSocketImpl: FakeWebSocket, log: () => {}, reload: false, pollMs: 5, signal: controller.signal });
    await tick();
    controller.abort();
    await running;
    assert.deepEqual(instances[0].sent.map((m) => m.method), ["Network.enable"]);
});

await test("runtime: a disallowed origin stops, force-stops the app, and cleans up", async () => {
    const { runAdb, calls } = makeAdb();
    const { FakeWebSocket, instances } = makeFakeWebSocket({
        P1: [req("http://localhost:3010/", "Document"), req("https://js.stripe.com/v3/secret?k=pk_live_SECRET", "Script"), req("https://example.com/after")],
    });
    const logs = [];
    const result = await runNetworkWatch({ runAdb, fetchTargets: async () => [pageTarget], WebSocketImpl: FakeWebSocket, log: (l) => logs.push(l), pollMs: 5 });
    assert.equal(result.exitCode, EXIT_VIOLATION);
    assert.equal(result.violations.length, 1, "stops at the first violation");
    assert.equal(result.violations[0].category, "stripe");
    assert.ok(calls.some((a) => a.join(" ") === `shell am force-stop ${STAGING_DEBUG_APP_ID}`));
    assert.ok(!calls.some((a) => a.join(" ") === `shell am force-stop ${ANDROID_APP_ID}`), "never force-stops the Play build");
    assert.ok(calls.some((a) => a.join(" ") === "forward --remove tcp:9333"));
    assert.ok(instances[0].closed);
    const output = logs.join("\n");
    assert.match(output, /STOP   https:\/\/js\.stripe\.com  category=stripe/);
    assert.match(output, /NETWORK_WATCH_RESULT=STOP/);
    assert.doesNotMatch(output, /SECRET|pk_live|secret\?/);
});

await test("runtime: Production traffic from a service worker also stops", async () => {
    const { runAdb } = makeAdb();
    const { FakeWebSocket } = makeFakeWebSocket({ SW1: [req(`https://${PROD}.supabase.co/rest/v1/x`)] });
    const result = await runNetworkWatch({ runAdb, fetchTargets: async () => [swTarget], WebSocketImpl: FakeWebSocket, log: () => {}, pollMs: 5 });
    assert.equal(result.exitCode, EXIT_VIOLATION);
    assert.equal(result.violations[0].category, "production");
    assert.equal(result.violations[0].targetType, "service_worker");
});

await test("runtime: --no-force-stop still stops the watch without killing the app", async () => {
    const { runAdb, calls } = makeAdb();
    const { FakeWebSocket } = makeFakeWebSocket({ P1: [req("https://telemetry.nextjs.org/api")] });
    const result = await runNetworkWatch({ runAdb, fetchTargets: async () => [pageTarget], WebSocketImpl: FakeWebSocket, log: () => {}, forceStopOnViolation: false, pollMs: 5 });
    assert.equal(result.exitCode, EXIT_VIOLATION);
    assert.ok(!calls.some((a) => a.includes("force-stop")));
});

await test("runtime: preconditions fail closed without forwarding or leaking adb output", async () => {
    for (const [options, pattern] of [
        [{ state: "none" }, /no single authorized device/],
        [{ pid: "" }, /not running as a single process/],
        [{ pid: "4242 4343" }, /not running as a single process/],
        [{ socketPid: "9999" }, /no WebView DevTools socket/],
        [{ forwardOk: false }, /could not forward/],
    ]) {
        const { runAdb, calls } = makeAdb(options);
        const logs = [];
        const result = await runNetworkWatch({ runAdb, fetchTargets: async () => { throw new Error("unexpected"); }, WebSocketImpl: class {}, log: (l) => logs.push(l) });
        assert.equal(result.exitCode, EXIT_PRECONDITION, JSON.stringify(options));
        assert.match(logs.join("\n"), pattern);
        assert.doesNotMatch(logs.join("\n"), new RegExp(FAKE_SERIAL));
        if (options.forwardOk === false) continue;
        assert.ok(!calls.some((a) => a[0] === "forward" && a[1] !== "--remove"), "no forward before preconditions pass");
    }
});

await test("runtime: losing the DevTools endpoint reports visibility lost", async () => {
    const { runAdb, calls } = makeAdb();
    const logs = [];
    const result = await runNetworkWatch({
        runAdb,
        fetchTargets: async () => {
            throw new Error("ECONNREFUSED");
        },
        WebSocketImpl: class {},
        log: (l) => logs.push(l),
        pollMs: 2,
        maxPollFailures: 3,
    });
    assert.equal(result.exitCode, EXIT_VISIBILITY_LOST);
    assert.match(logs.join("\n"), /VISIBILITY LOST/);
    assert.match(logs.join("\n"), /NETWORK_WATCH_RESULT=INCOMPLETE/);
    assert.ok(calls.some((a) => a.join(" ") === "forward --remove tcp:9333"));
});

await test("runtime: refuses to watch the Play/Production app ID without touching adb", async () => {
    assert.equal(STAGING_DEBUG_APP_ID, `${ANDROID_APP_ID}.staging`);
    const { runAdb, calls } = makeAdb();
    const logs = [];
    const result = await runNetworkWatch({ runAdb, appId: ANDROID_APP_ID, fetchTargets: async () => [], WebSocketImpl: class {}, log: (l) => logs.push(l) });
    assert.equal(result.exitCode, EXIT_PRECONDITION);
    assert.match(logs.join("\n"), /only the staging debug app/);
    assert.equal(calls.length, 0);
});

await test("locateAppDevtoolsSocket selects the app's own socket", () => {
    const { runAdb } = makeAdb({ pid: "4242" });
    const located = locateAppDevtoolsSocket(runAdb);
    assert.equal(located.ok, true);
    assert.equal(located.socket.name, "webview_devtools_remote_4242");
});

await test("runtime: a poster request mid-session does not stop the watch", async () => {
    const { runAdb, calls } = makeAdb();
    const { FakeWebSocket } = makeFakeWebSocket({
        P1: [req("http://localhost:3010/", "Document"), req("android-webview-video-poster:default_video_poster/42", "Image"), req(`https://${STAGING}.supabase.co/rest/v1/videos`)],
    });
    const logs = [];
    const controller = new AbortController();
    const running = runNetworkWatch({ runAdb, fetchTargets: async () => [pageTarget], WebSocketImpl: FakeWebSocket, log: (l) => logs.push(l), pollMs: 5, signal: controller.signal });
    await tick();
    controller.abort();
    const result = await running;
    assert.equal(result.exitCode, EXIT_OK);
    assert.equal(result.violations.length, 0);
    assert.ok(!calls.some((a) => a.includes("force-stop")));
    assert.match(logs.join("\n"), /NETWORK_WATCH_RESULT=PASS/);
});

await test("runtime: a hosted poster-scheme URL to Production still stops and force-stops", async () => {
    const { runAdb, calls } = makeAdb();
    const { FakeWebSocket } = makeFakeWebSocket({ P1: [req("android-webview-video-poster://www.digitalmusicdatabase.com/x", "Image")] });
    const result = await runNetworkWatch({ runAdb, fetchTargets: async () => [pageTarget], WebSocketImpl: FakeWebSocket, log: () => {}, pollMs: 5 });
    assert.equal(result.exitCode, EXIT_VIOLATION);
    assert.equal(result.violations[0].category, "production");
    assert.ok(calls.some((a) => a.join(" ") === `shell am force-stop ${STAGING_DEBUG_APP_ID}`));
});

if (failures) {
    console.log(`\nandroid-webview-network-watch.test.mjs FAILED (${failures})`);
    process.exit(1);
}
console.log("\nandroid-webview-network-watch.test.mjs PASS");
