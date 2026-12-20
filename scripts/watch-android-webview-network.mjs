#!/usr/bin/env node
/**
 * Staging device-test WebView network watch (10S.57).
 *
 *   node scripts/watch-android-webview-network.mjs [--port 3010] [--devtools-port 9333] [--no-reload] [--no-force-stop]
 *
 * Start after `npx cap run android --live-reload …` has launched the debug app.
 * Exit codes: 0 allowlist-only, 2 precondition, 3 STOP (disallowed origin), 4 visibility lost.
 */
import { spawnSync } from "node:child_process";

import { DEFAULT_STAGING_PORT, parseStagingPort } from "../lib/android-staging-isolation.mjs";
import {
    DEFAULT_DEVTOOLS_LOCAL_PORT,
    EXIT_PRECONDITION,
    runNetworkWatch,
    stagingNetworkPolicy,
} from "../lib/android-webview-network-watch.mjs";

function readPortOption(args, name, fallback) {
    const index = args.indexOf(name);
    if (index < 0) return fallback;
    const port = parseStagingPort(args[index + 1] ?? "invalid");
    if (port === null) {
        console.log(`PRECONDITION  ${name} must be a port between 1024 and 65535`);
        process.exit(EXIT_PRECONDITION);
    }
    return port;
}

const args = process.argv.slice(2);
const stagingPort = readPortOption(args, "--port", DEFAULT_STAGING_PORT);
const devtoolsPort = readPortOption(args, "--devtools-port", DEFAULT_DEVTOOLS_LOCAL_PORT);
if (devtoolsPort === stagingPort) {
    console.log("PRECONDITION  --devtools-port must differ from the staging port");
    process.exit(EXIT_PRECONDITION);
}

const adbProbe = spawnSync("adb", ["version"], { encoding: "utf8", timeout: 15000 });
if (adbProbe.status !== 0) {
    console.log("PRECONDITION  adb not found on PATH (source ~/.config/mdb-android/build-env.sh)");
    process.exit(EXIT_PRECONDITION);
}

const runAdb = (adbArgs) => spawnSync("adb", adbArgs, { encoding: "utf8", timeout: 15000, stdio: ["ignore", "pipe", "pipe"] });

async function fetchTargets(port) {
    const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(3000) });
    if (!response.ok) throw new Error(`DevTools list HTTP ${response.status}`);
    return response.json();
}

const controller = new AbortController();
process.once("SIGINT", () => controller.abort());
process.once("SIGTERM", () => controller.abort());

const result = await runNetworkWatch({
    runAdb,
    fetchTargets,
    policy: stagingNetworkPolicy(stagingPort),
    localPort: devtoolsPort,
    reload: !args.includes("--no-reload"),
    forceStopOnViolation: !args.includes("--no-force-stop"),
    signal: controller.signal,
});
process.exit(result.exitCode);
