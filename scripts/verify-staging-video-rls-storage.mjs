/**
 * Staging video RLS + storage guard verification (anon/authenticated only for deny cases).
 * Never uses service_role for anonymous-denial probes.
 *
 * Usage: node scripts/verify-staging-video-rls-storage.mjs
 * Env: .env.staging.local (staging ref jzlegcbotqfzevtczwhx)
 * Optional: PHASE8D_PREVIEW_BASE_URL for hosted playback route probes.
 */
import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadMixtapeStagingE2eCredentialsFromFile } from "./lib/load-mixtape-staging-e2e-credentials.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const STAGING_REF = "jzlegcbotqfzevtczwhx";
const PRODUCTION_REF = "aehuszoadgqtbkxsliyy";

const results = [];
let fails = 0;

function record(id, status, detail = {}) {
    results.push({ id, status, detail, at: new Date().toISOString() });
    if (status === "FAIL") fails += 1;
    const safe = JSON.stringify({ id, status, detail });
    console.log(safe);
}

function parseEnv(path) {
    const env = {};
    if (!existsSync(path)) return env;
    for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
        const t = line.trim();
        if (!t || t.startsWith("#")) continue;
        const i = t.indexOf("=");
        if (i < 1) continue;
        env[t.slice(0, i).trim()] = t.slice(i + 1).trim();
    }
    return env;
}

function decodeJwtRef(token) {
    if (!token || !token.includes(".")) return "";
    try {
        return String(JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8")).ref || "");
    } catch {
        return "";
    }
}

function hashPrefix(value) {
    return createHash("sha256").update(String(value)).digest("hex").slice(0, 12);
}

function normalizeSupabaseUrl(raw) {
    return String(raw || "").replace(/\/rest\/v1\/?$/i, "").replace(/\/$/, "");
}

async function signInClient(email, password) {
    const client = createClient(url, anonKey, { auth: { persistSession: false } });
    const login = await client.auth.signInWithPassword({ email, password });
    if (login.error || !login.data.session) {
        return null;
    }
    await client.auth.setSession({
        access_token: login.data.session.access_token,
        refresh_token: login.data.session.refresh_token,
    });
    return { client, userId: login.data.user?.id || "" };
}

const env = parseEnv(join(root, ".env.staging.local"));
const url = normalizeSupabaseUrl(env.NEXT_PUBLIC_SUPABASE_URL || "");
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

if (!url.includes(STAGING_REF) || url.includes(PRODUCTION_REF)) {
    record("staging-ref-guard", "FAIL", { reason: "NEXT_PUBLIC_SUPABASE_URL must target staging only" });
    process.exit(1);
}
if (decodeJwtRef(anonKey) !== STAGING_REF) {
    record("staging-anon-key-guard", "FAIL", { reason: "anon key project ref mismatch" });
    process.exit(1);
}

const anon = createClient(url, anonKey, { auth: { persistSession: false } });

// --- Metadata: clear catalog ---
const { data: clearRows, error: clearErr } = await anon
    .from("videos")
    .select("id,moderation_state,storage_path")
    .eq("moderation_state", "clear")
    .limit(3);

if (clearErr) {
    record("anon-metadata-clear-catalog", "FAIL", { message: clearErr.message.slice(0, 120) });
} else if (!clearRows?.length) {
    record("anon-metadata-clear-catalog", "BLOCKED", { reason: "no_moderation_clear_video_rows" });
} else {
    record("anon-metadata-clear-catalog", "PASS", {
        rowCount: clearRows.length,
        sampleIdPrefixes: clearRows.map((r) => String(r.id).slice(0, 8)),
    });
}

// --- Metadata: hold / non-clear ---
const { data: holdPeek, error: holdPeekErr } = await anon
    .from("videos")
    .select("id,moderation_state")
    .in("moderation_state", ["takedown_pending", "removed"])
    .limit(1);

if (holdPeekErr) {
    record("anon-metadata-hold-denied", "FAIL", { message: holdPeekErr.message.slice(0, 120) });
} else if (holdPeek?.length) {
    record("anon-metadata-hold-denied", "FAIL", {
        reason: "anon_can_read_hold_metadata",
        count: holdPeek.length,
        sampleIdPrefix: String(holdPeek[0]?.id || "").slice(0, 8),
    });
} else {
    record("anon-metadata-hold-denied", "BLOCKED", {
        reason: "no_hold_video_rows_on_staging_to_assert_denial",
    });
}

// --- Storage probes (anon only; path from clear metadata, redacted in output) ---
const probePath = clearRows?.[0]?.storage_path
    ? String(clearRows[0].storage_path).replace(/^\/+/, "")
  : "";

if (!probePath) {
    record("anon-storage-download-denied", "BLOCKED", { reason: "no_clear_video_storage_path" });
    record("anon-storage-signed-url-denied", "BLOCKED", { reason: "no_clear_video_storage_path" });
} else {
    const pathHashPrefix = hashPrefix(probePath);

    const dlOrigin = await anon.storage.from("videos").download(probePath, {
        cacheNonce: Date.now(),
    });
    const enc = probePath.split("/").map(encodeURIComponent).join("/");
    const objectHttp = await fetch(`${url}/storage/v1/object/videos/${enc}?mdb8h=${Date.now()}`, {
        headers: {
            apikey: anonKey,
            Authorization: `Bearer ${anonKey}`,
        },
        cache: "no-store",
    });
    const denied =
        (dlOrigin.error && !dlOrigin.data)
        || objectHttp.status >= 400;
    if (denied) {
        record("anon-storage-download-denied", "PASS", {
            pathHashPrefix,
            httpStatus: objectHttp.status,
            error: dlOrigin.error?.message?.slice(0, 100) || null,
            probe: "origin_cache_bust_and_cacheNonce",
        });
    } else {
        record("anon-storage-download-denied", "FAIL", {
            pathHashPrefix,
            httpStatus: objectHttp.status,
            note: "origin_still_returns_bytes",
            downloadSize: dlOrigin.data?.size ?? null,
        });
    }

    const signed = await anon.storage.from("videos").createSignedUrl(probePath, 60);
    if (signed.error && !signed.data?.signedUrl) {
        record("anon-storage-signed-url-denied", "PASS", {
            pathHashPrefix,
            error: signed.error.message.slice(0, 100),
        });
    } else {
        record("anon-storage-signed-url-denied", "FAIL", {
            pathHashPrefix,
            note: "signed_url_created_without_auth",
        });
    }
}

const list = await anon.storage.from("videos").list("", { limit: 5 });
if (list.error) {
    record("anon-storage-bucket-list-denied", "PASS", { error: list.error.message.slice(0, 100) });
} else if (!list.data?.length) {
    record("anon-storage-bucket-list-denied", "PASS", { entryCount: 0 });
} else {
    record("anon-storage-bucket-list-denied", "FAIL", {
        entryCount: list.data.length,
        note: "anon_list_returned_entries",
    });
}

// --- Authenticated owner storage (optional) ---
loadMixtapeStagingE2eCredentialsFromFile();
const accountsPath = join(root, "tmp-creator-upload-agreement-e2e/accounts.env");
let ownerEmail = String(process.env.MDB_MIXTAPE_E2E_EMAIL || "").trim();
let ownerPassword = String(process.env.MDB_MIXTAPE_E2E_PASSWORD || "").trim();
if ((!ownerEmail || !ownerPassword) && existsSync(accountsPath)) {
    const acc = parseEnv(accountsPath);
    ownerEmail = acc.MDB_CUA_E2E_ACCOUNT_B_EMAIL || "";
    ownerPassword = acc.MDB_CUA_E2E_ACCOUNT_B_PASSWORD || "";
}

const accFile = existsSync(accountsPath) ? parseEnv(accountsPath) : {};
const accountCandidates = [
    { label: "mixtape", email: ownerEmail, password: ownerPassword },
    {
        label: "cua_b",
        email: accFile.MDB_CUA_E2E_ACCOUNT_B_EMAIL || "",
        password: accFile.MDB_CUA_E2E_ACCOUNT_B_PASSWORD || "",
    },
    {
        label: "cua_a",
        email: accFile.MDB_CUA_E2E_ACCOUNT_A_EMAIL || "",
        password: accFile.MDB_CUA_E2E_ACCOUNT_A_PASSWORD || "",
    },
].filter((c) => c.email && c.password);

if (!accountCandidates.length) {
    record("authenticated-owner-storage-read", "BLOCKED", { reason: "no_owner_credentials" });
} else {
    const primary = accountCandidates[0];
    const ownerSession = await signInClient(primary.email, primary.password);
    if (!ownerSession?.userId) {
        record("authenticated-owner-storage-read", "BLOCKED", { reason: "owner_sign_in_failed" });
    } else {
        const uid = ownerSession.userId;
        const listOwn = await ownerSession.client.storage.from("videos").list(uid, { limit: 1 });
        if (listOwn.error) {
            record("authenticated-owner-storage-read", "FAIL", {
                userIdPrefix: uid.slice(0, 8),
                error: listOwn.error.message.slice(0, 100),
            });
        } else {
            record("authenticated-owner-storage-read", "PASS", {
                userIdPrefix: uid.slice(0, 8),
                entriesInOwnerPrefix: listOwn.data?.length ?? 0,
            });
        }
    }
}

// Non-owner authenticated: download a path owned by another user (from anon-visible metadata).
const pathOwnerPrefix = probePath ? probePath.split("/").filter(Boolean)[0] || "" : "";
let nonOwnerSession = null;
for (const candidate of accountCandidates) {
    const session = await signInClient(candidate.email, candidate.password);
    if (session?.userId && pathOwnerPrefix && session.userId !== pathOwnerPrefix) {
        nonOwnerSession = session;
        break;
    }
}

if (!probePath || !pathOwnerPrefix) {
    record("authenticated-non-owner-storage-download-denied", "BLOCKED", {
        reason: "no_known_object_path",
    });
} else if (!nonOwnerSession) {
    record("authenticated-non-owner-storage-download-denied", "BLOCKED", {
        reason: "no_second_account_or_path_owner_matches_all_accounts",
        pathOwnerPrefix: pathOwnerPrefix.slice(0, 8),
    });
} else {
    const pathHashPrefix = hashPrefix(probePath);
    const peerDl = await nonOwnerSession.client.storage.from("videos").download(probePath);
    if (peerDl.error && !peerDl.data) {
        record("authenticated-non-owner-storage-download-denied", "PASS", {
            pathHashPrefix,
            actorUserIdPrefix: nonOwnerSession.userId.slice(0, 8),
            pathOwnerPrefix: pathOwnerPrefix.slice(0, 8),
            error: peerDl.error.message.slice(0, 100),
        });
    } else {
        record("authenticated-non-owner-storage-download-denied", "FAIL", {
            pathHashPrefix,
            actorUserIdPrefix: nonOwnerSession.userId.slice(0, 8),
            pathOwnerPrefix: pathOwnerPrefix.slice(0, 8),
            note: "non_owner_download_succeeded",
        });
    }
}

// --- Hosted playback (optional Preview; no signed URLs logged) ---
const previewBase = String(process.env.PHASE8D_PREVIEW_BASE_URL || "").replace(/\/$/, "");
if (!previewBase) {
    record("hosted-public-video-playback", "BLOCKED", { reason: "PHASE8D_PREVIEW_BASE_URL_unset" });
    record("hosted-hold-playback-matrix", "BLOCKED", { reason: "PHASE8D_PREVIEW_BASE_URL_unset" });
} else if (!clearRows?.[0]?.id) {
    record("hosted-public-video-playback", "BLOCKED", { reason: "no_clear_video_id" });
    record("hosted-hold-playback-matrix", "BLOCKED", { reason: "no_hold_fixture" });
} else {
    const videoId = clearRows[0].id;
    try {
        const res = await fetch(`${previewBase}/api/videos/${videoId}/playback`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
        });
        const body = await res.json().catch(() => ({}));
        const ok = res.status === 200 && body?.ok === true && typeof body?.signedUrl === "string";
        record("hosted-public-video-playback", ok ? "PASS" : "FAIL", {
            httpStatus: res.status,
            accessMode: body?.accessMode,
            signedUrlReturned: Boolean(body?.signedUrl),
        });
    } catch (error) {
        record("hosted-public-video-playback", "FAIL", {
            message: String(error?.message || error).slice(0, 120),
        });
    }
    record("hosted-hold-playback-matrix", "BLOCKED", {
        reason: "hold_video_fixtures_and_credentials_unavailable",
    });
}

const summary = {
    script: "verify-staging-video-rls-storage.mjs",
    stagingRef: STAGING_REF,
    migrationApplied: "unknown_run_after_phase_3_apply",
    results,
    failCount: fails,
};

console.log("\n--- summary ---");
console.log(JSON.stringify(summary, null, 2));

if (fails > 0) {
    console.error("\nverify-staging-video-rls-storage.mjs FAIL");
    process.exit(1);
}
console.log("\nverify-staging-video-rls-storage.mjs PASS");