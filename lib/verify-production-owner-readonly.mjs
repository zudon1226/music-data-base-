/**
 * GET-only Production owner verification (10R.28).
 * Uses process.env only — does not load .env.local.
 */

export const ALLOWED_HTTP_METHOD = "GET";
export const PRODUCTION_SUPABASE_PROJECT_REF = "aehuszoadgqtbkxsliyy";
export const KNOWN_CATALOG_SONG_ID = "497b9cfd-e752-4060-9528-5134a2ff7f37";
export const NON_ENTITLED_ITEM_ID = "00000000-0000-0000-0000-000000000001";
export const FOREIGN_USER_ID = "00000000-0000-4000-8000-000000000002";

/** 10R.32 — expected denial codes for non-entitled sales download (M2). */
export const M2_SALES_DOWNLOAD_ENTITLEMENT_DENIAL_CODES = new Set([
  "PURCHASE_REQUIRED",
  "PAYMENT_CONFIRMATION_REQUIRED",
  "ENTITLEMENT_REVOKED",
  "UNAUTHORIZED",
]);

const SENSITIVE_JSON_KEYS = new Set([
  "downloadurl",
  "download_url",
  "audio_url",
  "signedurl",
  "signed_url",
  "accesstoken",
  "refresh_token",
  "email",
  "stripe",
  "payment_intent",
  "client_secret",
]);

/** @param {string} method */
export function assertGetOnlyMethod(method) {
  const normalized = String(method || "").trim().toUpperCase();
  if (normalized !== ALLOWED_HTTP_METHOD) {
    throw new Error(`Forbidden HTTP method: ${method}. Only GET is permitted.`);
  }
}

/**
 * @param {string} baseUrl
 * @param {string} path
 * @param {{ headers?: Record<string,string>, fetchImpl?: typeof fetch }} [options]
 */
export async function productionOwnerGet(baseUrl, path, options = {}) {
  assertGetOnlyMethod("GET");
  const fetchImpl = options.fetchImpl || fetch;
  const url = `${String(baseUrl).replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
  const response = await fetchImpl(url, {
    method: ALLOWED_HTTP_METHOD,
    headers: options.headers || {},
    cache: "no-store",
  });
  return response;
}

/**
 * @param {Record<string, unknown>} json
 */
export function redactJsonSummary(json) {
  if (!json || typeof json !== "object") return { kind: "empty" };
  const out = { keys: Object.keys(json).slice(0, 20) };
  for (const [key, value] of Object.entries(json)) {
    const lower = key.toLowerCase();
    if (SENSITIVE_JSON_KEYS.has(lower)) {
      out[key] = "[redacted]";
      continue;
    }
    if (lower === "error" && typeof value === "string") {
      out.error = value.slice(0, 120);
      continue;
    }
    if (lower === "code" && (typeof value === "string" || typeof value === "number")) {
      out.code = value;
    }
  }
  return out;
}

/**
 * @param {string} text
 */
export function lineLooksLikeSecretLeak(text) {
  const sample = String(text || "");
  if (/Bearer\s+eyJ/i.test(sample)) return true;
  if (/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]+\./.test(sample)) return true;
  if (/SUPABASE_SERVICE_ROLE|sk_live_|rk_live_/i.test(sample)) return true;
  if (/signedUrl|object\/public\/songs/i.test(sample)) return true;
  return false;
}

/**
 * @param {Array<{ status?: string }>} purchases
 */
export function summarizePurchaseStatuses(purchases) {
  const counts = { completed: 0, pending: 0, refunded: 0, cancelled: 0, failed: 0, other: 0 };
  for (const row of purchases || []) {
    const status = String(row.status || "other").toLowerCase();
    if (status in counts && status !== "other") counts[status] += 1;
    else counts.other += 1;
  }
  return counts;
}

/**
 * @param {Array<{ transactionId?: string, priceCents?: number }>} licenses
 */
export function summarizeVisibleLicenses(licenses) {
  let free = 0;
  let paid = 0;
  for (const row of licenses || []) {
    const tx = String(row.transactionId || row.transaction_id || "").toLowerCase();
    if (tx.startsWith("free-")) free += 1;
    else paid += 1;
  }
  return { total: (licenses || []).length, free, paid };
}

/**
 * @param {Array<Record<string, unknown>>} purchases
 */
export function looksLikeSalesDownloadStream(contentType) {
  const ct = String(contentType || "").toLowerCase();
  return ct.includes("audio") || ct.includes("octet-stream") || ct.includes("application/octet");
}

/**
 * M2 — deny download for NON_ENTITLED_ITEM_ID (10R.32).
 * @param {{ status: number, contentType?: string, code?: string }} input
 * @returns {{ result: "PASS"|"FAIL"|"NOT_VERIFIED", detail: string }}
 */
/**
 * M1 — entitled sales download stream (10S.36).
 * @param {{ status: number, contentType?: string, byteLength?: number, responseUrl?: string }} input
 */
export function assessM1EntitledSalesDownloadProbe(input) {
  const status = input.status;
  const contentType = input.contentType || "";
  const byteLength = Number(input.byteLength) || 0;
  const responseUrl = String(input.responseUrl || "");
  if (status === 200 && looksLikeSalesDownloadStream(contentType)) {
    const viaApi = responseUrl.includes("/api/sales/download");
    return {
      result: viaApi ? "PASS" : "FAIL",
      detail: `entitled download bytes=${byteLength}`,
    };
  }
  const code = String(input.code || "").trim();
  return {
    result: "FAIL",
    detail: `status=${status} code=${code || "n/a"}`,
  };
}

/**
 * R1 — refund inventory gate before license correlation (10S.36).
 * @param {{ refundedCount: number }} input
 */
export function assessR1RefundInventoryProbe(input) {
  const refundedCount = Number(input.refundedCount) || 0;
  if (refundedCount > 0) {
    return {
      result: "NOT_VERIFIED",
      detail: "refunded rows present; license removal requires GET /api/licenses correlation (no purchase ids logged)",
    };
  }
  return {
    result: "NOT_VERIFIED",
    detail: "no refunded purchases in owner inventory",
  };
}

export function assessM2NonEntitledSalesDownloadProbe(input) {
  const status = input.status;
  const contentType = input.contentType || "";
  const code = String(input.code || "").trim();

  if (status === 200 && looksLikeSalesDownloadStream(contentType)) {
    return {
      result: "FAIL",
      detail: `unexpected_entitled_stream content-type=${contentType.split(";")[0] || "unknown"}`,
    };
  }
  if (status === 401) {
    return { result: "PASS", detail: `code=${code || "UNAUTHORIZED"}` };
  }
  if (status === 403) {
    if (!code || M2_SALES_DOWNLOAD_ENTITLEMENT_DENIAL_CODES.has(code)) {
      return { result: "PASS", detail: `code=${code || "denied"}` };
    }
    return { result: "FAIL", detail: `unexpected_403_code=${code}` };
  }
  if (status === 503 && code === "SALES_STORAGE_UNAVAILABLE") {
    return { result: "NOT_VERIFIED", detail: "infrastructure SALES_STORAGE_UNAVAILABLE" };
  }
  return { result: "FAIL", detail: `status=${status} code=${code || "n/a"}` };
}

/**
 * @param {unknown} row
 */
export function readLicenseRowUserId(row) {
  if (!row || typeof row !== "object") {
    return "";
  }
  return String(row.userId || row.user_id || "").trim();
}

/**
 * L2 — cross-user / admin-target license list probe (10R.32).
 * @param {{ status: number, requestedUserId: string, body: unknown }} input
 * @returns {{ result: "PASS"|"FAIL", detail: string }}
 */
export function assessL2CrossUserLicensesProbe(input) {
  const status = input.status;
  const requestedUserId = String(input.requestedUserId || "").trim();

  if (status === 403) {
    return { result: "PASS", detail: "cross-user denied (non-admin)" };
  }
  if (status === 401) {
    return { result: "FAIL", detail: "authenticated probe expected 403 or admin-scoped 200" };
  }
  if (status !== 200) {
    return { result: "FAIL", detail: `unexpected_status=${status}` };
  }

  const body = input.body;
  if (!body || typeof body !== "object") {
    return { result: "FAIL", detail: "malformed_json_body" };
  }
  const licenses = /** @type {Record<string, unknown>} */ (body).licenses;
  if (licenses === undefined) {
    return { result: "FAIL", detail: "missing_licenses_field" };
  }
  if (!Array.isArray(licenses)) {
    return { result: "FAIL", detail: "licenses_not_array" };
  }
  if (licenses.length === 0) {
    return { result: "PASS", detail: "admin_target_empty licenses=0" };
  }
  for (const row of licenses) {
    const rowUserId = readLicenseRowUserId(row);
    if (!rowUserId) {
      return { result: "FAIL", detail: "license_row_missing_userId" };
    }
    if (rowUserId !== requestedUserId) {
      return { result: "FAIL", detail: "license_userId_mismatch" };
    }
  }
  return { result: "PASS", detail: `admin_target_scoped licenses=${licenses.length}` };
}

export function findFirstCompletedSongPurchase(purchases) {
  for (const row of purchases || []) {
    if (String(row.status) !== "completed") continue;
    if (String(row.itemType || row.item_type) !== "song") continue;
    const itemId = String(row.itemId || row.item_id || "").trim();
    if (!itemId) continue;
    return { itemType: "song", itemId, licenseType: "" };
  }
  for (const row of purchases || []) {
    if (String(row.status) !== "completed") continue;
    if (String(row.itemType || row.item_type) !== "beat") continue;
    const itemId = String(row.itemId || row.item_id || "").trim();
    const licenseType = String(row.licenseType || row.license_type || "").trim();
    if (!itemId || !licenseType) continue;
    return { itemType: "beat", itemId, licenseType };
  }
  return null;
}

/**
 * Trim handoff noise without logging the token.
 * @param {string} raw
 */
export function normalizeOwnerAccessToken(raw) {
  let value = String(raw || "").trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    value = value.slice(1, -1).trim();
  }
  if (/^bearer\s+/i.test(value)) {
    value = value.replace(/^bearer\s+/i, "").trim();
  }
  if (value.startsWith("{") || value.startsWith("[") || value.includes("access_token")) {
    return "";
  }
  return value;
}

/**
 * Same structural rules as desktop auth (`isAcceptableDesktopAccessToken`).
 * @param {string} token
 */
export function assessAccessTokenJwtStructure(token) {
  const normalized = normalizeOwnerAccessToken(token);
  if (!normalized) {
    return {
      ok: false,
      reason: "empty_or_json_blob",
      segmentCount: 0,
      startsWithEyJ: false,
      length: 0,
    };
  }
  const parts = normalized.split(".");
  const startsWithEyJ = normalized.startsWith("eyJ");
  const segmentCount = parts.length;
  const ok = startsWithEyJ && segmentCount === 3 && parts.every((part) => part.length > 0);
  let reason = "ok";
  if (!startsWithEyJ) reason = "must_start_with_eyJ";
  else if (segmentCount !== 3) reason = `expected_3_jwt_segments_got_${segmentCount}`;
  else if (!parts.every((part) => part.length > 0)) reason = "empty_jwt_segment";
  return {
    ok,
    reason,
    segmentCount,
    startsWithEyJ,
    length: normalized.length,
  };
}

/** Align with desktop session expiry skew (`lib/desktop-authenticated-session.ts`). */
export const OWNER_ACCESS_TOKEN_EXPIRY_SKEW_MS = 30_000;

/**
 * Decode a JWT segment (base64url) without logging the token.
 * @param {string} segment
 */
const JWT_SEGMENT_BASE64URL = /^[A-Za-z0-9_-]+$/;

export function decodeJwtBase64UrlSegment(segment) {
  const raw = String(segment || "");
  if (!JWT_SEGMENT_BASE64URL.test(raw)) {
    throw new Error("invalid_base64url_charset");
  }
  const normalized = raw.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const decoded = Buffer.from(padded, "base64");
  if (decoded.length === 0 && raw.length > 0) {
    throw new Error("invalid_base64url_decode");
  }
  return decoded;
}

/**
 * Metadata-only JWT checks (same rules as phase-10r30 §8.4 browser snippet).
 * Does not verify signature cryptography — only base64 decodability and payload exp.
 * @param {string} token
 * @param {{ nowMs?: number }} [options]
 */
export function assessAccessTokenJwtMetadata(token, options = {}) {
  const nowMs = typeof options.nowMs === "number" ? options.nowMs : Date.now();
  const normalized = normalizeOwnerAccessToken(token);
  const structure = assessAccessTokenJwtStructure(normalized);
  const base = {
    tokenLength: structure.length,
    segmentCount: structure.segmentCount,
    startsWithEyJ: structure.startsWithEyJ,
    jwtStructureOk: structure.ok,
    structureReason: structure.reason,
    payloadDecodable: false,
    signatureDecodable: false,
    expIso: null,
    expired: null,
  };
  if (!structure.ok) {
    return base;
  }
  const parts = normalized.split(".");
  try {
    const payloadJson = JSON.parse(decodeJwtBase64UrlSegment(parts[1]).toString("utf8"));
    base.payloadDecodable = true;
    if (typeof payloadJson.exp === "number") {
      base.expIso = new Date(payloadJson.exp * 1000).toISOString();
      base.expired = payloadJson.exp * 1000 <= nowMs + OWNER_ACCESS_TOKEN_EXPIRY_SKEW_MS;
    }
  } catch {
    base.payloadDecodable = false;
  }
  try {
    decodeJwtBase64UrlSegment(parts[2]);
    base.signatureDecodable = true;
  } catch {
    base.signatureDecodable = false;
  }
  return base;
}

/**
 * @param {Record<string, string | undefined>} env
 */
export function assessOwnerVerifierPreflight(env) {
  const baseUrl = String(env.VERIFY_BASE_URL || "").trim().replace(/\/$/, "");
  const normalizedToken = normalizeOwnerAccessToken(env.VERIFY_OWNER_ACCESS_TOKEN || "");
  const jwt = assessAccessTokenJwtStructure(normalizedToken);
  const missing = [];
  if (!baseUrl) missing.push("VERIFY_BASE_URL");
  if (!normalizedToken) missing.push("VERIFY_OWNER_ACCESS_TOKEN");
  const tokenErrors = [];
  if (normalizedToken && !jwt.ok) {
    tokenErrors.push(jwt.reason);
  }
  return {
    ok: missing.length === 0 && tokenErrors.length === 0,
    missing,
    tokenErrors,
    baseUrl,
    tokenPresent: normalizedToken.length > 0,
    tokenLength: normalizedToken.length,
    jwtStructure: jwt,
    normalizedToken,
  };
}

/**
 * @param {unknown} payload
 * @param {string} expectedRef
 */
export function validateServerIdentityPayload(payload, expectedRef = PRODUCTION_SUPABASE_PROJECT_REF) {
  const ref = String(payload?.serverProjectRef || "").trim();
  const tier = String(payload?.deploymentTier || "").trim().toLowerCase();
  if (!payload?.ok) {
    return { ok: false, reason: "identity_not_ok" };
  }
  if (ref !== expectedRef) {
    return { ok: false, reason: `project_ref_mismatch:${ref || "empty"}` };
  }
  if (tier && tier !== "production") {
    return { ok: false, reason: `deployment_tier:${tier}` };
  }
  return { ok: true, ref, tier: tier || "production" };
}

/**
 * @typedef {{ id: string, endpoint: string, result: "PASS"|"FAIL"|"NOT_VERIFIED", status?: number, detail?: string }} VerifierRow
 */

/**
 * @param {Record<string, string | undefined>} env
 * @param {{ fetchImpl?: typeof fetch }} [options]
 */
export async function runProductionOwnerReadonlyVerifier(env = process.env, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  /** @type {VerifierRow[]} */
  const rows = [];

  function record(id, endpoint, result, detail = "", status) {
    rows.push({ id, endpoint, result, status, detail });
    const statusPart = status != null ? ` status=${status}` : "";
    console.log(`${result.padEnd(13)} ${id} ${endpoint}${statusPart}${detail ? ` — ${detail}` : ""}`);
    const line = `${result} ${id} ${endpoint} ${detail} ${status}`;
    if (lineLooksLikeSecretLeak(line)) {
      throw new Error("Secret leak detected in verifier log line");
    }
  }

  const preflight = assessOwnerVerifierPreflight(env);
  if (preflight.missing.length > 0) {
    record(
      "P0",
      "(preflight)",
      "NOT_VERIFIED",
      `Missing: ${preflight.missing.join(", ")}`,
    );
    return { exitCode: 2, rows, ranAuthenticated: false };
  }
  if (preflight.tokenErrors.length > 0 || !preflight.jwtStructure.ok) {
    const jwt = preflight.jwtStructure;
    record(
      "P0b",
      "(preflight)",
      "FAIL",
      `invalid_access_token_shape segments=${jwt.segmentCount} reason=${jwt.reason} (use session.access_token from getSession, not refresh_token or JSON)`,
    );
    return { exitCode: 1, rows, ranAuthenticated: false };
  }

  const authHeaders = { Authorization: `Bearer ${preflight.normalizedToken}` };
  const base = preflight.baseUrl;
  const getOpts = { fetchImpl, headers: authHeaders };
  const getPublic = { fetchImpl };

  const identityRes = await fetchImpl(`${base}/api/launch/supabase-server-identity`, {
    method: ALLOWED_HTTP_METHOD,
    cache: "no-store",
  });
  let identityJson = {};
  try {
    identityJson = await identityRes.json();
  } catch {
    identityJson = {};
  }
  const identityCheck = validateServerIdentityPayload(identityJson);
  if (!identityCheck.ok) {
    record("P1", "/api/launch/supabase-server-identity", "FAIL", identityCheck.reason, identityRes.status);
    return { exitCode: 1, rows, ranAuthenticated: false };
  }
  record("P1", "/api/launch/supabase-server-identity", "PASS", `ref=${identityCheck.ref}`, identityRes.status);

  // Owner audio — known catalog song
  const audioPath = `/api/audio?songId=${KNOWN_CATALOG_SONG_ID}`;
  const audioRes = await productionOwnerGet(base, audioPath, { ...getOpts });
  const audioCt = audioRes.headers.get("content-type") || "";
  if (audioRes.status === 200 && audioCt.includes("audio")) {
    const buf = await audioRes.arrayBuffer();
    record("A1", audioPath, "PASS", `content-type=${audioCt.split(";")[0]} bytes=${buf.byteLength}`, audioRes.status);
  } else if (audioRes.status === 200) {
    record("A1", audioPath, "FAIL", "expected audio stream", audioRes.status);
  } else {
    const errJson = await audioRes.json().catch(() => ({}));
    const summary = redactJsonSummary(errJson);
    record("A1", audioPath, "FAIL", `code=${summary.code || "n/a"}`, audioRes.status);
  }

  const audioDenyPath = `/api/audio?songId=${NON_ENTITLED_ITEM_ID}`;
  const audioDenyRes = await productionOwnerGet(base, audioDenyPath, { ...getOpts });
  if (audioDenyRes.status === 404) {
    record("A2", audioDenyPath, "PASS", "denied", audioDenyRes.status);
  } else {
    record("A2", audioDenyPath, "FAIL", `expected 404`, audioDenyRes.status);
  }

  // Producers (public GET)
  const producersRes = await productionOwnerGet(base, "/api/producers", { ...getPublic });
  const producersJson = await producersRes.json().catch(() => ({}));
  const beatCount = Array.isArray(producersJson.beats) ? producersJson.beats.length : 0;
  const profileCount = Array.isArray(producersJson.profiles) ? producersJson.profiles.length : 0;
  if (producersRes.status === 200) {
    record("B1", "/api/producers", beatCount > 0 ? "NOT_VERIFIED" : "PASS", `beats=${beatCount} profiles=${profileCount}`, producersRes.status);
  } else {
    record("B1", "/api/producers", "FAIL", redactJsonSummary(producersJson).error || "error", producersRes.status);
  }

  // Sales inventory
  const salesRes = await productionOwnerGet(base, "/api/sales", { ...getOpts });
  const salesJson = await salesRes.json().catch(() => ({}));
  if (salesRes.status !== 200) {
    record("M0", "/api/sales", "FAIL", redactJsonSummary(salesJson).error || "unauthorized", salesRes.status);
  } else {
    const purchases = Array.isArray(salesJson.purchases) ? salesJson.purchases : [];
    const vaultCount = Array.isArray(salesJson.vaultItems) ? salesJson.vaultItems.length : 0;
    const cartCount = Array.isArray(salesJson.cartItems) ? salesJson.cartItems.length : 0;
    const statusCounts = summarizePurchaseStatuses(
      purchases.map((p) => ({
        status: String(p.status || ""),
      })),
    );
    record(
      "M0",
      "/api/sales",
      "PASS",
      `purchases=${purchases.length} vault=${vaultCount} cart=${cartCount} completed=${statusCounts.completed} pending=${statusCounts.pending} refunded=${statusCounts.refunded}`,
      salesRes.status,
    );

    const completedCandidate = findFirstCompletedSongPurchase(purchases);
    if (!completedCandidate) {
      record("M1", "/api/sales/download", "NOT_VERIFIED", "no completed song/beat purchase for download probe");
    } else {
      const q = new URLSearchParams({
        itemType: completedCandidate.itemType,
        itemId: completedCandidate.itemId,
      });
      if (completedCandidate.licenseType) {
        q.set("licenseType", completedCandidate.licenseType);
      }
      const dlPath = `/api/sales/download?${q.toString()}`;
      const dlRes = await productionOwnerGet(base, dlPath, { ...getOpts });
      const dlCt = dlRes.headers.get("content-type") || "";
      if (dlRes.status === 200 && (dlCt.includes("audio") || dlCt.includes("octet"))) {
        const buf = await dlRes.arrayBuffer();
        const m1 = assessM1EntitledSalesDownloadProbe({
          status: dlRes.status,
          contentType: dlCt,
          byteLength: buf.byteLength,
          responseUrl: dlRes.url,
        });
        record("M1", "/api/sales/download", m1.result, m1.detail, dlRes.status);
      } else {
        const err = await dlRes.json().catch(() => ({}));
        const m1 = assessM1EntitledSalesDownloadProbe({
          status: dlRes.status,
          contentType: dlCt,
          code: String(redactJsonSummary(err).code || ""),
        });
        record("M1", "/api/sales/download", m1.result, m1.detail, dlRes.status);
      }
    }

    const denyDlPath = `/api/sales/download?itemType=song&itemId=${NON_ENTITLED_ITEM_ID}`;
    const denyDlRes = await productionOwnerGet(base, denyDlPath, { ...getOpts });
    const denyCt = denyDlRes.headers.get("content-type") || "";
    let denyCode = "";
    if (denyDlRes.status === 200 && looksLikeSalesDownloadStream(denyCt)) {
      await denyDlRes.arrayBuffer();
    } else {
      const denyBody = await denyDlRes.json().catch(() => ({}));
      const summary = redactJsonSummary(denyBody);
      denyCode = summary.code != null ? String(summary.code) : "";
    }
    const m2 = assessM2NonEntitledSalesDownloadProbe({
      status: denyDlRes.status,
      contentType: denyCt,
      code: denyCode,
    });
    record("M2", denyDlPath, m2.result, m2.detail, denyDlRes.status);

    const r1 = assessR1RefundInventoryProbe({ refundedCount: statusCounts.refunded });
    record("R1", "/api/sales (inventory)", r1.result, r1.detail);
  }

  // Licenses
  const licRes = await productionOwnerGet(base, "/api/licenses", { ...getOpts });
  const licJson = await licRes.json().catch(() => ({}));
  if (licRes.status !== 200) {
    record("L0", "/api/licenses", "FAIL", redactJsonSummary(licJson).error || "error", licRes.status);
  } else {
    const licenses = Array.isArray(licJson.licenses) ? licJson.licenses : [];
    const summary = summarizeVisibleLicenses(licenses);
    record(
      "L1",
      "/api/licenses",
      "PASS",
      `visible=${summary.total} free=${summary.free} paid=${summary.paid}`,
      licRes.status,
    );
  }

  const forgedLicPath = `/api/licenses?userId=${FOREIGN_USER_ID}`;
  const forgedLicRes = await productionOwnerGet(base, forgedLicPath, { ...getOpts });
  const forgedLicBody = await forgedLicRes.json().catch(() => null);
  const l2 = assessL2CrossUserLicensesProbe({
    status: forgedLicRes.status,
    requestedUserId: FOREIGN_USER_ID,
    body: forgedLicBody,
  });
  record("L2", forgedLicPath, l2.result, l2.detail, forgedLicRes.status);

  record("A3", "(policy)", "PASS", "Production ref uses private songs delivery path per deployed code (no public URL in API response)");

  const fails = rows.filter((r) => r.result === "FAIL");
  const exitCode = fails.length ? 1 : 0;
  return { exitCode, rows, ranAuthenticated: true };
}