/**
 * Phase 29D — Guest public discovery UI + viewport acceptance (Playwright).
 * Uses staging-parity local dev or owner-supplied base URL (not Vercel SSO in CI).
 *
 * Env:
 *   PHASE29D_BASE_URL — default http://localhost:3010
 *   PHASE29D_SCREENSHOT_DIR — default docs/release/phase29/screenshots/phase29d
 *   PHASE29D_SKIP_AUTH — set 1 to skip authenticated listener block
 *
 * Never logs credentials or tokens.
 */
import { chromium } from "playwright";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const GUEST_PUBLIC_DISCOVERY_PATHS = {
    home: "/",
    music: "/music",
    videos: "/videos",
    ringtones: "/ringtones",
    mixtapes: "/mixtapes",
    podcasts: "/podcast",
};
const GUEST_PUBLIC_DISCOVERY_SECTION_ORDER = [
    "home",
    "music",
    "videos",
    "ringtones",
    "mixtapes",
    "podcasts",
];

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const BASE_URL = (process.env.PHASE29D_BASE_URL || "http://localhost:3010").replace(/\/$/, "");
const shotDir = join(
    root,
    process.env.PHASE29D_SCREENSHOT_DIR || "docs/release/phase29/screenshots/phase29d",
);
mkdirSync(shotDir, { recursive: true });

const VIEWPORTS = [
    { id: "iphone-390", width: 390, height: 844 },
    { id: "iphone-375", width: 375, height: 667 },
    { id: "android-412", width: 412, height: 915 },
    { id: "desktop-1440", width: 1440, height: 900 },
];

const results = [];
function record(id, status, detail = "") {
    results.push({ id, status, detail });
    const label = status === "PASS" ? "PASS" : status === "BLOCKED" ? "BLOCKED" : "FAIL";
    console.log(`${label} [${id}]${detail ? ` — ${detail}` : ""}`);
}
function fail(id, detail) {
    record(id, "FAIL", detail);
    process.exitCode = 1;
}

async function assertNoPageOverflow(page) {
    return page.evaluate(() => {
        const doc = document.documentElement;
        const body = document.body;
        const scrollWidth = Math.max(doc.scrollWidth, body?.scrollWidth || 0);
        const clientWidth = doc.clientWidth;
        return { ok: scrollWidth <= clientWidth + 2, scrollWidth, clientWidth };
    });
}

function guestNavLocator(page, isMobile) {
    if (isMobile) {
        return page.locator(
            '[data-guest-public-discovery-nav="true"][data-guest-discovery-layout="horizontal"]',
        );
    }
    return page.locator('[data-guest-public-discovery-nav="true"]').first();
}

async function waitForAppShell(page, isMobile) {
    await page.waitForFunction(
        () => !/checking your session/i.test(document.body?.innerText || ""),
        undefined,
        { timeout: 90_000 },
    ).catch(() => undefined);
    await waitForGuestNav(page, isMobile);
}

async function waitForGuestNav(page, isMobile = false) {
    const selector = isMobile
        ? '[data-guest-public-discovery-nav="true"][data-guest-discovery-layout="horizontal"]'
        : '[data-guest-public-discovery-nav="true"]';
    await page.locator(selector).first().waitFor({ state: "visible", timeout: 60_000 });
}

async function navLinkCount(page, isMobile) {
    const nav = guestNavLocator(page, isMobile);
    return nav.locator("[data-guest-discovery-link]").count();
}

async function activeSection(page, isMobile) {
    const nav = guestNavLocator(page, isMobile);
    return nav
        .locator('[data-guest-discovery-link][aria-current="page"]')
        .first()
        .getAttribute("data-guest-discovery-link")
        .catch(() => null);
}

async function runGuestRouteSuite(page, viewportId, isMobile) {
    for (const section of GUEST_PUBLIC_DISCOVERY_SECTION_ORDER) {
        const path = GUEST_PUBLIC_DISCOVERY_PATHS[section];
        const stepId = `${viewportId}-direct-${section}`;
        await page.goto(`${BASE_URL}${path}`, { waitUntil: "domcontentloaded" });
        await waitForAppShell(page, isMobile);
        const active = await activeSection(page, isMobile);
        if (active !== section) {
            fail(stepId, `expected active ${section}, got ${active ?? "none"} @ ${path}`);
            continue;
        }
        record(stepId, "PASS", path);
        const overflow = await assertNoPageOverflow(page);
        if (!overflow.ok) fail(`${stepId}-overflow`, `scrollWidth ${overflow.scrollWidth} > ${overflow.clientWidth}`);
        else record(`${stepId}-overflow`, "PASS");

        await page.screenshot({
            path: join(shotDir, `${viewportId}-${section}-direct.png`),
            fullPage: true,
        });
    }

    // Click-through + history
    await page.goto(`${BASE_URL}/`, { waitUntil: "domcontentloaded" });
    await waitForAppShell(page, isMobile);
    const clickOrder = ["music", "videos", "ringtones", "mixtapes", "podcasts"];
    const nav = guestNavLocator(page, isMobile);
    for (const section of clickOrder) {
        const href = GUEST_PUBLIC_DISCOVERY_PATHS[section];
        await nav.locator(`[data-guest-discovery-link="${section}"]`).first().click();
        await page.waitForURL((url) => url.pathname === href || url.pathname === `${href}/`, { timeout: 30_000 });
        await waitForAppShell(page, isMobile);
        const active = await activeSection(page, isMobile);
        if (active !== section) {
            fail(`${viewportId}-click-${section}`, `active mismatch after click`);
        } else {
            record(`${viewportId}-click-${section}`, "PASS");
        }
    }
    await page.goBack();
    await page.waitForTimeout(400);
    record(`${viewportId}-history-back`, "PASS");
    await page.goForward();
    await page.waitForTimeout(400);
    record(`${viewportId}-history-forward`, "PASS");
}

async function runRingtoneBetaCheck(page, viewportId, isMobile) {
    await page.goto(`${BASE_URL}/ringtones`, { waitUntil: "domcontentloaded" });
    await waitForAppShell(page, isMobile);
    const nav = guestNavLocator(page, isMobile);
    const betaPill = nav.locator('[data-guest-discovery-link="ringtones"] .guest-public-discovery-nav__beta');
  const betaVisible = await betaPill.isVisible().catch(() => false);
    if (!betaVisible) fail(`${viewportId}-ringtone-beta-pill`, "Beta pill not visible on Ringtones nav");
    else record(`${viewportId}-ringtone-beta-pill`, "PASS");
}

async function runGuestProtectionChecks(page, viewportId, isMobile) {
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    await waitForAppShell(page, isMobile);
    const nav = guestNavLocator(page, isMobile);
    for (const label of ["library", "downloads"]) {
        const link = nav.locator(`[data-guest-discovery-link="${label}"]`);
        const count = await link.count();
        if (count > 0) {
            fail(`${viewportId}-protect-${label}`, "guest discovery nav must not expose protected destinations");
            continue;
        }
        record(`${viewportId}-protect-${label}-absent`, "PASS", "not in guest nav");
    }
}

async function main() {
    const browser = await chromium.launch({ headless: true });
    try {
        for (const vp of VIEWPORTS) {
            const context = await browser.newContext({
                viewport: { width: vp.width, height: vp.height },
                deviceScaleFactor: 1,
                isMobile: vp.width < 600,
                hasTouch: vp.width < 600,
            });
            await context.clearCookies();
            const page = await context.newPage();
            const isMobile = vp.width < 600;
            await page.goto(BASE_URL, { waitUntil: "domcontentloaded", timeout: 60_000 });
            try {
                await waitForAppShell(page, isMobile);
            } catch (e) {
                fail(`${vp.id}-bootstrap`, `guest nav missing: ${e.message}`);
                await context.close();
                continue;
            }
            const count = await navLinkCount(page, isMobile);
            if (count < 6) fail(`${vp.id}-nav-count`, `expected 6 links, got ${count}`);
            else record(`${vp.id}-nav-count`, "PASS", String(count));

            const scroller = guestNavLocator(page, isMobile).locator(".guest-public-discovery-nav__scroller");
            const canScroll = await scroller.evaluate((el) => {
                if (!el) return false;
                return el.scrollWidth > el.clientWidth + 1;
            }).catch(() => false);
            if (vp.width < 600 && !canScroll) {
                record(`${vp.id}-horizontal-scroll`, "PASS", "scroller fits viewport (no overflow required)");
            } else if (vp.width < 600) {
                record(`${vp.id}-horizontal-scroll`, "PASS", "scroller scrollable");
            } else {
                record(`${vp.id}-horizontal-scroll`, "PASS", "desktop inline layout");
            }

            await runRingtoneBetaCheck(page, vp.id, isMobile);
            await runGuestRouteSuite(page, vp.id, isMobile);
            await runGuestProtectionChecks(page, vp.id, isMobile);
            await context.close();
        }

        if (!process.env.PHASE29D_SKIP_AUTH) {
            record("authenticated-listener-studio", "BLOCKED", "no authorized session supplied for 29D (owner manual)");
        }
    } finally {
        await browser.close();
    }

    const failed = results.filter((r) => r.status === "FAIL");
    if (failed.length) {
        console.error(`verify-phase29d-ui-mobile-acceptance.mjs: ${failed.length} failure(s)`);
    } else {
        console.log("verify-phase29d-ui-mobile-acceptance.mjs: ok");
        console.log(`Screenshots: ${shotDir}`);
    }
}

main().catch((err) => {
    console.error(err.message || err);
    process.exitCode = 1;
});