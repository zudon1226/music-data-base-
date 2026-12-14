/**
 * Staging video playback: public URL fails, signed playback API succeeds (no secrets logged).
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
for (const line of readFileSync(join(root, ".env.staging.local"), "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 0) continue;
    process.env[t.slice(0, i).trim()] = t.slice(i + 1).trim();
}

let projectUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const sb = createClient(projectUrl, serviceKey, { auth: { persistSession: false } });

const { data: rows } = await sb
    .from("videos")
    .select("id,title,storage_path,video_url")
    .ilike("title", "%Staging Video Test%")
    .order("created_at", { ascending: false })
    .limit(1);

const row = rows?.[0];
if (!row) {
    console.error("FAIL no staging test video row");
    process.exit(1);
}

const publicUrl = String(row.video_url || "");
const publicHead = await fetch(publicUrl, { method: "HEAD" }).catch(() => null);
const publicType = publicHead?.headers.get("content-type") || "";
const publicStatus = publicHead?.status || 0;

const api = await fetch(`http://localhost:3010/api/videos/${row.id}/playback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
});
const apiJson = await api.json().catch(() => ({}));
const signedUrl = apiJson.signedUrl || "";
let signedHeadStatus = 0;
let signedType = "";
let ftypOk = false;
if (signedUrl) {
    const signedHead = await fetch(signedUrl, { method: "HEAD" });
    signedHeadStatus = signedHead.status;
    signedType = signedHead.headers.get("content-type") || "";
    const range = await fetch(signedUrl, { headers: { Range: "bytes=0-15" } });
    const buf = Buffer.from(await range.arrayBuffer());
    ftypOk = buf.slice(4, 8).toString("ascii") === "ftyp";
}

const report = {
    videoId: row.id,
    title: row.title,
    publicUrlHost: (() => { try { return new URL(publicUrl).hostname; } catch { return ""; } })(),
    publicStatus,
    publicIsJsonError: publicType.includes("application/json"),
    apiStatus: api.status,
    apiOk: apiJson.ok === true,
    signedHeadStatus,
    signedType,
    ftypOk,
};

const pass = report.publicIsJsonError
    && report.apiStatus === 200
    && report.apiOk
    && signedHeadStatus === 200
    && signedType.startsWith("video/")
    && ftypOk;

if (!pass) {
    console.error("FAIL verify-staging-video-playback-http", JSON.stringify(report));
    process.exit(1);
}
console.log("PASS verify-staging-video-playback-http", JSON.stringify(report));