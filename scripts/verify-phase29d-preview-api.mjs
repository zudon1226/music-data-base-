/**
 * Phase 29D — Preview HTTP/API acceptance via authenticated Vercel CLI curl (no bypass secrets logged).
 */
import process from "node:process";
import { vercelPreviewRequest } from "./lib/vercel-preview-http.mjs";

const base = (
    process.env.PREVIEW_BASE_URL
    || "https://music-data-base-pwa-clean-git-baseline-recovered-43ha1u3ht.vercel.app"
).replace(/\/$/, "");
const STAGING_REF = "jzlegcbotqfzevtczwhx";
const failures = [];

function pass(msg) {
    console.log(`PASS ${msg}`);
}

async function get(path) {
    const r = await vercelPreviewRequest(base, path);
    return { status: r.status, body: r.body, text: r.text, ok: r.ok };
}

const routes = ["/", "/music", "/videos", "/ringtones", "/mixtapes", "/podcast"];
for (const route of routes) {
    const { status } = await get(route);
    if (status !== 200) failures.push(`${route} expected 200 got ${status}`);
    else pass(`${route} -> ${status}`);
}

const songs = await get("/api/songs");
if (songs.status !== 200) failures.push(`/api/songs status ${songs.status}`);
else {
    const blob = JSON.stringify(songs.body || {});
    if (!blob.includes(STAGING_REF)) failures.push("/api/songs not on staging ref");
    else pass("/api/songs staging ref");
}

const market = await get("/api/ringtones/marketplace");
const marketBody = market.body && typeof market.body === "object" ? market.body : {};
if (market.status !== 200) failures.push("marketplace GET failed");
else if (!marketBody.publicBetaPaidPurchaseLocked) failures.push("publicBetaPaidPurchaseLocked must be true");
else if (marketBody.paidCheckoutAvailable) failures.push("paidCheckoutAvailable must be false");
else pass("ringtone beta purchase lock");

const upload = await vercelPreviewRequest(base, "/api/upload-audio", {
    method: "POST",
    body: {},
});
if (upload.status !== 401) {
    failures.push(`guest upload expected 401 got ${upload.status}`);
} else {
    pass("guest POST /api/upload-audio -> 401");
}

if (failures.length) {
    console.error("verify-phase29d-preview-api.mjs FAILED:");
    for (const f of failures) console.error(` - ${f}`);
    process.exit(1);
}
console.log("verify-phase29d-preview-api.mjs: ok");