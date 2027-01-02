#!/usr/bin/env node
/**
 * Phase 6 browser layout evidence (Playwright emulation only — not physical devices).
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, devices } from "playwright";
import {
    applyPhase6EnvToProcess,
    assertPhase6Isolation,
    ENV_FILE,
} from "./mixtape-phase6-supabase-lib.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const shotsDir = path.join(root, "docs/audits/mixtape-phase6-browser");
const evidencePath = path.join(root, "docs/audits/mixtape-phase6-browser-evidence.json");
const records = [];

function record(name, ok, detail = {}) {
    records.push({ name, ok, detail });
    if (!ok) console.error(`FAIL: ${name}`, detail);
}

function waitForNextReady(nextProc, url, timeoutMs = 240000) {
    const deadline = Date.now() + timeoutMs;
    let sawReady = false;
    return new Promise((resolve, reject) => {
        const onData = (chunk) => {
            if (chunk.toString().includes("Ready in")) sawReady = true;
        };
        nextProc.stdout?.on("data", onData);
        nextProc.stderr?.on("data", onData);
        const tick = () => {
            if (Date.now() > deadline) {
                reject(new Error(`Timeout waiting for Next.js ready (${url})`));
                return;
            }
            const req = http.get(url, { timeout: 5000 }, (res) => {
                res.resume();
                if ((sawReady || res.statusCode) && res.statusCode && res.statusCode < 500) {
                    resolve(true);
                    return;
                }
                setTimeout(tick, 2000);
            });
            req.on("error", () => setTimeout(tick, 2000));
            req.on("timeout", () => {
                req.destroy();
                setTimeout(tick, 2000);
            });
        };
        setTimeout(tick, 2000);
    });
}

async function captureScreenshots(base) {
    fs.mkdirSync(shotsDir, { recursive: true });
    const browser = await chromium.launch({ headless: true });
    const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await desktop.goto(base, { waitUntil: "domcontentloaded", timeout: 120000 });
    await desktop.waitForTimeout(2500);
    const desktopShot = path.join(shotsDir, "desktop-home-emulated.png");
    await desktop.screenshot({ path: desktopShot, fullPage: true });
    record("desktop home screenshot (emulated)", fs.existsSync(desktopShot), { path: desktopShot });

    const iosCtx = await browser.newContext({ ...devices["iPhone 14"] });
    const iosPage = await iosCtx.newPage();
    await iosPage.goto(base, { waitUntil: "domcontentloaded", timeout: 120000 });
    await iosPage.waitForTimeout(2500);
    const iosShot = path.join(shotsDir, "ios-safari-viewport-emulated.png");
    await iosPage.screenshot({ path: iosShot, fullPage: true });
    record("iOS viewport screenshot (Playwright emulation, not physical device)", fs.existsSync(iosShot), { path: iosShot });

    const androidCtx = await browser.newContext({ ...devices["Pixel 7"] });
    const androidPage = await androidCtx.newPage();
    await androidPage.goto(base, { waitUntil: "domcontentloaded", timeout: 120000 });
    await androidPage.waitForTimeout(2500);
    const androidShot = path.join(shotsDir, "android-chrome-viewport-emulated.png");
    await androidPage.screenshot({ path: androidShot, fullPage: true });
    record("Android viewport screenshot (Playwright emulation, not physical device)", fs.existsSync(androidShot), { path: androidShot });

    await browser.close();
}

function writeEvidence(extra = {}) {
    const fails = records.filter((row) => !row.ok).length;
    const evidence = {
        mode: "playwright-emulation-only",
        physicalDeviceTesting: "not performed in this harness",
        passed: records.length - fails,
        failed: fails,
        records,
        timestamp: new Date().toISOString(),
        ...extra,
    };
    fs.writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
    if (fails) {
        console.error(`verify-mixtape-phase6-browser.mjs FAIL (${fails}/${records.length})`);
        process.exit(1);
    }
    console.log(`verify-mixtape-phase6-browser.mjs PASS (${records.length} checks)`);
    console.log(`Evidence: ${evidencePath}`);
}

async function main() {
    if (process.env.SKIP_MIXTAPE_PHASE6_BROWSER === "1") {
        console.log("verify-mixtape-phase6-browser.mjs SKIP (SKIP_MIXTAPE_PHASE6_BROWSER=1)");
        return;
    }
    assertPhase6Isolation();
    if (!fs.existsSync(ENV_FILE)) {
        throw new Error(`Run scripts/run-mixtape-phase6-supabase.mjs first (${ENV_FILE} missing).`);
    }
    applyPhase6EnvToProcess();
    process.env.NODE_ENV = "development";

    const port = String(process.env.PORT || "3106");
    const base = process.env.PHASE6_SITE_URL || `http://127.0.0.1:${port}`;

    if (process.env.PHASE6_USE_EXISTING_SERVER === "1") {
        await captureScreenshots(base);
        writeEvidence({ siteUrl: base, server: "existing" });
        return;
    }

    const nextProc = spawn("npx", ["next", "dev", "-p", port], {
        cwd: root,
        env: { ...process.env },
        stdio: ["ignore", "pipe", "pipe"],
    });
    let nextLog = "";
    nextProc.stdout?.on("data", (chunk) => { nextLog += chunk.toString(); });
    nextProc.stderr?.on("data", (chunk) => { nextLog += chunk.toString(); });

    try {
        await waitForNextReady(nextProc, base);
        await captureScreenshots(base);
    }
    finally {
        nextProc.kill("SIGTERM");
    }
    writeEvidence({ siteUrl: base, nextLogTail: nextLog.slice(-2000) });
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
});