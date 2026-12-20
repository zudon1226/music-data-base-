/**
 * Production video read-only verification (10S.10).
 * Uses process.env only — does not load .env.local.
 * Never logs signed URLs, JWTs, or storage object paths.
 */

import { lineLooksLikeSecretLeak, redactJsonSummary } from "./verify-production-owner-readonly.mjs";

export const PRODUCTION_SUPABASE_PROJECT_REF = "aehuszoadgqtbkxsliyy";
export const NON_EXISTENT_VIDEO_ID = "00000000-0000-0000-0000-000000000001";

const SIGNED_URL_JSON_KEYS = new Set(["signedurl", "signed_url"]);

/**
 * @param {string} line
 */
export function lineLooksLikeVideoSecretLeak(line) {
  if (lineLooksLikeSecretLeak(line)) return true;
  const sample = String(line || "");
  if (/object\/public\/videos\//i.test(sample)) return true;
  if (/object\/videos\/[a-f0-9-]{8,}/i.test(sample)) return true;
  if (/token=[A-Za-z0-9%._~-]{40,}/i.test(sample)) return true;
  return false;
}

/**
 * @param {Record<string, unknown>} json
 */
export function summarizePlaybackJson(json) {
  const summary = redactJsonSummary(json);
  if (json && typeof json === "object") {
    for (const key of Object.keys(json)) {
      if (SIGNED_URL_JSON_KEYS.has(key.toLowerCase()) && json[key]) {
        summary[key] = "[redacted]";
      }
    }
    if (typeof json.ok === "boolean") summary.ok = json.ok;
  }
  return summary;
}

/**
 * @param {{ status: number, summary?: Record<string, unknown> }} probe
 */
export function assessB6MissingVideoPlayback(probe) {
  const status = Number(probe.status);
  const code = String(probe.summary?.code || "");
  if (status === 404 && code === "NOT_FOUND") {
    return { result: "PASS", detail: "NOT_FOUND" };
  }
  return { result: "FAIL", detail: `status=${status} code=${code || "?"}` };
}

/**
 * @param {{ status: number, summary?: Record<string, unknown> }} probe
 */
export function assessB5PlaybackApi(probe) {
  const status = Number(probe.status);
  const ok = probe.summary?.ok === true;
  if (status === 200 && ok) {
    return { result: "PASS", detail: "playback_ok" };
  }
  return { result: "FAIL", detail: `status=${status} ok=${String(probe.summary?.ok)}` };
}

/**
 * @param {{ headStatus: number, contentType: string, ftypOk: boolean }} probe
 */
export function assessB5SignedVideoBytes(probe) {
  const headStatus = Number(probe.headStatus);
  const type = String(probe.contentType || "");
  if (headStatus !== 200) {
    return { result: "FAIL", detail: `headStatus=${headStatus}` };
  }
  if (!type.startsWith("video/")) {
    return { result: "FAIL", detail: `contentType=${type.slice(0, 40)}` };
  }
  if (!probe.ftypOk) {
    return { result: "FAIL", detail: "ftyp_missing" };
  }
  return { result: "PASS", detail: "video_ftyp" };
}

/**
 * @param {{ status: number, isJsonError?: boolean }} probe
 */
export function assessAnonStorageObjectDeny(probe) {
  const status = Number(probe.status);
  if (status === 400 || status === 403 || status === 404) {
    return { result: "PASS", detail: `deny_${status}` };
  }
  if (status === 200 && probe.isJsonError) {
    return { result: "PASS", detail: "json_error_body" };
  }
  if (status === 200) {
    return { result: "FAIL", detail: "unexpected_200" };
  }
  return { result: "NOT_VERIFIED", detail: `status=${status}` };
}

/**
 * @param {Record<string, string | undefined>} env
 */
export function assessVideoReadonlyPreflight(env) {
  const missing = [];
  if (!String(env.VERIFY_BASE_URL || "").trim()) missing.push("VERIFY_BASE_URL");
  return { ok: missing.length === 0, missing };
}

/** Document why B5 cannot run without Production fixture + operator authorization (10S.35). */
export function assessB5BlockedWithoutFixture(env) {
  const clearId = String(env.PRODUCTION_CLEAR_VIDEO_ID || "").trim();
  if (clearId) {
    return { blocked: false, reasons: [] };
  }
  return {
    blocked: true,
    reasons: [
      "PRODUCTION_CLEAR_VIDEO_ID unset",
      "Production catalog has zero clear videos and zero videos-bucket objects (10S.18/10S.19)",
      "Requires owner-authorized fixture F1–F2 before B5a/B5b; synthetic tests do not satisfy B5",
    ],
  };
}

/**
 * @param {string} baseUrl
 * @param {string} videoId
 * @param {{ fetchImpl?: typeof fetch }} [options]
 */
export async function postVideoPlayback(baseUrl, videoId, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const url = `${String(baseUrl).replace(/\/$/, "")}/api/videos/${videoId}/playback`;
  const response = await fetchImpl(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
    cache: "no-store",
  });
  const text = await response.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = {};
  }
  return { status: response.status, json, summary: summarizePlaybackJson(json) };
}

/**
 * In-memory signed URL fetch — caller must not log URL.
 *
 * @param {string} signedUrl
 * @param {{ fetchImpl?: typeof fetch }} [options]
 */
export async function probeSignedVideoBytes(signedUrl, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const head = await fetchImpl(signedUrl, { method: "HEAD", cache: "no-store" });
  const headStatus = head.status;
  const contentType = head.headers.get("content-type") || "";
  const range = await fetchImpl(signedUrl, {
    headers: { Range: "bytes=0-15" },
    cache: "no-store",
  });
  const buf = Buffer.from(await range.arrayBuffer());
  const ftypOk = buf.length >= 8 && buf.slice(4, 8).toString("ascii") === "ftyp";
  return { headStatus, contentType, ftypOk };
}

/**
 * @param {Record<string, string | undefined>} env
 * @param {{ fetchImpl?: typeof fetch }} [options]
 */
export async function runProductionVideoReadonlyVerifier(env, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const rows = [];
  const log = (id, result, detail = {}) => {
    const line = JSON.stringify({ id, result, detail });
    if (lineLooksLikeVideoSecretLeak(line)) {
      throw new Error(`Secret leak in video verifier log: ${id}`);
    }
    rows.push({ id, result, detail });
    console.log(line);
  };

  const preflight = assessVideoReadonlyPreflight(env);
  if (!preflight.ok) {
    log("preflight", "FAIL", { missing: preflight.missing });
    return { rows, exitCode: 1 };
  }

  const baseUrl = String(env.VERIFY_BASE_URL).replace(/\/$/, "");
  const clearId = String(env.PRODUCTION_CLEAR_VIDEO_ID || "").trim();
  const b5Gate = assessB5BlockedWithoutFixture(env);
  if (b5Gate.blocked) {
    log("B5-acceptance-gate", "BLOCKED", { reasons: b5Gate.reasons });
  }

  const b6 = await postVideoPlayback(baseUrl, NON_EXISTENT_VIDEO_ID, { fetchImpl });
  const b6Assess = assessB6MissingVideoPlayback({ status: b6.status, summary: b6.summary });
  log("B6-missing-video-playback", b6Assess.result, b6Assess.detail);

  if (!clearId) {
    log("B5-playback-api", "NOT_VERIFIED", { reason: "PRODUCTION_CLEAR_VIDEO_ID unset" });
    log("B5-signed-video-bytes", "NOT_VERIFIED", { reason: "PRODUCTION_CLEAR_VIDEO_ID unset" });
    log("B1-anon-object-videos", "NOT_VERIFIED", { reason: "no catalog fixture for path-aligned probe" });
  } else {
    const idPrefix = clearId.slice(0, 8);
    const b5 = await postVideoPlayback(baseUrl, clearId, { fetchImpl });
    const b5Api = assessB5PlaybackApi({ status: b5.status, summary: b5.summary });
    log("B5-playback-api", b5Api.result, { ...b5Api.detail, videoIdPrefix: idPrefix });

    let b5Bytes = { result: "NOT_VERIFIED", detail: "no_signed_url_in_response" };
    const signedUrl =
      typeof b5.json?.signedUrl === "string" ? b5.json.signedUrl : "";
    if (signedUrl) {
      const bytes = await probeSignedVideoBytes(signedUrl, { fetchImpl });
      b5Bytes = assessB5SignedVideoBytes(bytes);
    }
    log("B5-signed-video-bytes", b5Bytes.result, b5Bytes.detail);

    const supabaseUrl = String(env.NEXT_PUBLIC_SUPABASE_URL || "")
      .replace(/\/rest\/v1\/?$/i, "")
      .replace(/\/$/, "");
    const anonKey = String(env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
    if (supabaseUrl.includes(PRODUCTION_SUPABASE_PROJECT_REF) && anonKey) {
      const ts = Date.now();
      const objectUrl = `${supabaseUrl}/storage/v1/object/videos/mdb10s10-probe-${ts}?mdb10s10=${ts}`;
      const storageRes = await fetchImpl(objectUrl, {
        method: "GET",
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
        cache: "no-store",
      });
      const storageType = storageRes.headers.get("content-type") || "";
      const b1 = assessAnonStorageObjectDeny({
        status: storageRes.status,
        isJsonError: storageType.includes("application/json"),
      });
      log("B1-anon-object-videos", b1.result, b1.detail);
    } else {
      log("B1-anon-object-videos", "NOT_VERIFIED", {
        reason: "NEXT_PUBLIC_SUPABASE_URL/ANON_KEY not set for production ref",
      });
    }
  }

  const fails = rows.filter((r) => r.result === "FAIL").length;
  return { rows, exitCode: fails > 0 ? 1 : 0 };
}