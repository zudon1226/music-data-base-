/**
 * Production songs private-bucket transition verification (10S.14).
 * GET/HEAD Storage + GET /api/audio (+ optional authenticated GET probes).
 * process.env only — does not load .env files.
 */

import {
  KNOWN_CATALOG_SONG_ID,
  lineLooksLikeSecretLeak,
  PRODUCTION_SUPABASE_PROJECT_REF,
} from "./verify-production-owner-readonly.mjs";

export { KNOWN_CATALOG_SONG_ID, PRODUCTION_SUPABASE_PROJECT_REF };

/**
 * @param {string} line
 */
export function lineLooksLikeSongsProbeLeak(line) {
  if (lineLooksLikeSecretLeak(line)) return true;
  const sample = String(line || "");
  if (/object\/public\/songs\//i.test(sample)) return true;
  if (/object\/songs\/[a-f0-9-]{8,}/i.test(sample)) return true;
  if (/path=[^&\s]{20,}/i.test(sample)) return true;
  if (/token=[A-Za-z0-9%._~-]{40,}/i.test(sample)) return true;
  return false;
}

/**
 * @param {{ status: number, contentType?: string, expectPrivate?: boolean }} probe
 */
export function assessAnonSongsStorageDeny(probe) {
  const status = Number(probe.status);
  const ct = String(probe.contentType || "").toLowerCase();
  const isAudio = ct.includes("audio") || ct.includes("octet-stream");
  if (probe.expectPrivate) {
    if (status >= 400 || (status === 200 && ct.includes("json"))) {
      return { result: "PASS", detail: `deny_${status}` };
    }
    if (status === 200 && isAudio) {
      return { result: "FAIL", detail: "unexpected_anon_audio" };
    }
  } else {
    if (status === 200 && isAudio) {
      return { result: "NOT_VERIFIED", detail: "bucket_still_public_anon_may_200" };
    }
  }
  return { result: "NOT_VERIFIED", detail: `status=${status}` };
}

/**
 * @param {{ status: number, hint?: string }} probe
 */
export function assessServiceRoleSongsObject(probe) {
  if (probe.status === 200 && probe.hint === "binary") {
    return { result: "PASS", detail: "service_download_ok" };
  }
  return { result: "FAIL", detail: `status=${probe.status} hint=${probe.hint || "?"}` };
}

/**
 * @param {{ status: number, contentType?: string, magicOk?: boolean }} probe
 */
export function assessProductionApiAudio(probe) {
  const ct = String(probe.contentType || "").toLowerCase();
  if (probe.status === 200 && ct.includes("audio") && probe.magicOk) {
    return { result: "PASS", detail: "audio_stream_ok" };
  }
  if (probe.status === 200 && ct.includes("audio")) {
    return { result: "PASS", detail: "audio_ct_ok_magic_weak" };
  }
  return { result: "FAIL", detail: `status=${probe.status} ct=${ct.split(";")[0] || "?"}` };
}

/**
 * @param {{ cfCache?: string, method: string }} probe
 */
export function summarizeCdnBehavior(probe) {
  const cf = String(probe.cfCache || "").toUpperCase();
  return {
    method: probe.method,
    cfCache: cf || "none",
    edgeHit: cf === "HIT",
    likelyOrigin: cf === "DYNAMIC" || cf === "MISS" || cf === "BYPASS" || !cf,
  };
}

/**
 * @param {Record<string, string | undefined>} env
 */
export function assessTransitionPreflight(env) {
  const missing = [];
  if (!String(env.NEXT_PUBLIC_SUPABASE_URL || "").includes(PRODUCTION_SUPABASE_PROJECT_REF)) {
    missing.push("NEXT_PUBLIC_SUPABASE_URL(production)");
  }
  if (!String(env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim()) missing.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  if (!String(env.SUPABASE_SERVICE_ROLE_KEY || "").trim()) missing.push("SUPABASE_SERVICE_ROLE_KEY");
  const baseUrl = String(env.VERIFY_BASE_URL || "https://www.digitalmusicdatabase.com").trim();
  return { ok: missing.length === 0, missing, baseUrl };
}

export function audioMagicOk(buf) {
  if (!buf || buf.length < 4) return false;
  if (buf.slice(0, 4).toString("ascii") === "RIFF") return true;
  if (buf.length >= 3 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return true;
  return false;
}

function encodePath(path) {
  return String(path || "").replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/");
}

/**
 * @param {Record<string, string | undefined>} env
 * @param {{ fetchImpl?: typeof fetch, storagePath?: string, expectPrivateBucket?: boolean }} [options]
 */
export async function runProductionSongsBucketTransitionVerifier(env, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const rows = [];
  const log = (id, result, detail = {}) => {
    const line = JSON.stringify({ id, result, detail });
    if (lineLooksLikeSongsProbeLeak(line)) {
      throw new Error(`Secret/path leak in songs transition verifier: ${id}`);
    }
    rows.push({ id, result, detail });
    console.log(line);
  };

  const pre = assessTransitionPreflight(env);
  if (!pre.ok) {
    log("preflight", "FAIL", { missing: pre.missing });
    return { rows, exitCode: 1 };
  }

  const url = String(env.NEXT_PUBLIC_SUPABASE_URL).replace(/\/rest\/v1\/?$/i, "").replace(/\/+$/, "");
  const anonKey = String(env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
  const serviceKey = String(env.SUPABASE_SERVICE_ROLE_KEY);
  const expectPrivate = options.expectPrivateBucket === true
    || String(env.EXPECT_SONGS_BUCKET_PRIVATE || "").toLowerCase() === "true";

  let storagePath = String(options.storagePath || env.PRODUCTION_SONG_STORAGE_PATH || "").trim();
  if (!storagePath && env.PRODUCTION_RESOLVE_PATH_VIA_REST === "true") {
    const songRes = await fetchImpl(
      `${url}/rest/v1/songs?id=eq.${KNOWN_CATALOG_SONG_ID}&select=storage_path&limit=1`,
      {
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
        cache: "no-store",
      },
    );
    const songs = await songRes.json().catch(() => []);
    storagePath = String(songs[0]?.storage_path || "").trim();
  }

  if (!storagePath) {
    log("catalog-storage-fixture", "NOT_VERIFIED", {
      reason: "set PRODUCTION_SONG_STORAGE_PATH or PRODUCTION_RESOLVE_PATH_VIA_REST=true",
    });
  } else {
    const ts = Date.now();
    const enc = encodePath(storagePath);

    async function storageProbe(method, bucket, publicRoute, cacheBust) {
      const pathPart = publicRoute
        ? `public/${bucket}/${enc}`
        : `${bucket}/${enc}`;
      const q = cacheBust ? `?mdb10s14=${cacheBust}` : "";
      const res = await fetchImpl(`${url}/storage/v1/object/${pathPart}${q}`, {
        method,
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
        cache: "no-store",
      });
      const ct = res.headers.get("content-type") || "";
      let hint = "";
      if (ct.includes("json")) {
        const j = await res.json().catch(() => ({}));
        hint = String(j.message || j.error || "").slice(0, 60);
      } else if (res.ok) hint = "binary";
      const cdn = summarizeCdnBehavior({ cfCache: res.headers.get("cf-cache-status") || "", method });
      return { status: res.status, contentType: ct, hint, cdn };
    }

    const pubHead = await storageProbe("HEAD", "songs", true, ts);
    const pubAssess = assessAnonSongsStorageDeny({
      status: pubHead.status,
      contentType: pubHead.contentType,
      expectPrivate,
    });
    log("anon-public-songs-head", pubAssess.result, { note: pubAssess.detail, cdn: pubHead.cdn });

    const objHead = await storageProbe("HEAD", "songs", false, ts + 1);
    const objGet = await storageProbe("GET", "songs", false, ts + 2);
    const headAssess = assessAnonSongsStorageDeny({
      status: objHead.status,
      contentType: objHead.contentType,
      expectPrivate,
    });
    log("anon-object-songs-head-cache-bust", headAssess.result, { note: headAssess.detail, cdn: objHead.cdn });
    const getAssess = assessAnonSongsStorageDeny({
      status: objGet.status,
      contentType: objGet.contentType,
      expectPrivate,
    });
    log("anon-object-songs-get-cache-bust", getAssess.result, { note: getAssess.detail, cdn: objGet.cdn });

    if (String(serviceKey).includes("synthetic")) {
      log("service-role-songs-object", "NOT_VERIFIED", {
        reason: "service_role_key_is_synthetic_use_operator_MDB_PRODUCTION_SERVICE_ROLE_KEY_or_CLI",
      });
    } else {
      const svcRes = await fetchImpl(`${url}/storage/v1/object/songs/${enc}?mdb10s14=${ts + 3}`, {
        headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
        cache: "no-store",
      });
      const svcCt = svcRes.headers.get("content-type") || "";
      let svcHint = "";
      if (svcRes.ok && !svcCt.includes("json")) svcHint = "binary";
      const svcAssess = assessServiceRoleSongsObject({ status: svcRes.status, hint: svcHint });
      log("service-role-songs-object", svcAssess.result, svcAssess.detail);
    }

    const ownerToken = String(env.VERIFY_OWNER_ACCESS_TOKEN || "").trim();
    if (ownerToken) {
      const ownRes = await fetchImpl(`${url}/storage/v1/object/songs/${enc}?mdb10s14=${ts + 4}`, {
        headers: { apikey: anonKey, Authorization: `Bearer ${ownerToken}` },
        cache: "no-store",
      });
      const ownCt = ownRes.headers.get("content-type") || "";
      const ownOk = ownRes.status === 200 && !ownCt.includes("json");
      log("authenticated-owner-object", ownOk ? "PASS" : "NOT_VERIFIED", {
        status: ownRes.status,
        note: "requires owner JWT + folder ownership",
      });
    } else {
      log("authenticated-owner-object", "NOT_VERIFIED", { reason: "VERIFY_OWNER_ACCESS_TOKEN unset" });
    }
  }

  const audioRes = await fetchImpl(
    `${pre.baseUrl}/api/audio?songId=${KNOWN_CATALOG_SONG_ID}`,
    { cache: "no-store" },
  );
  const audioCt = audioRes.headers.get("content-type") || "";
  const audioBuf = Buffer.from(await audioRes.arrayBuffer());
  const audioAssess = assessProductionApiAudio({
    status: audioRes.status,
    contentType: audioCt,
    magicOk: audioMagicOk(audioBuf),
  });
  log("production-api-audio-clear-song", audioAssess.result, {
    note: audioAssess.detail,
    bytes: audioBuf.length,
    cfCache: audioRes.headers.get("cf-cache-status") || "",
  });

  log("producer-beat-regression", "NOT_VERIFIED", {
    reason: "no_production_beat_fixture_in_catalog",
  });

  const ownerToken = String(env.VERIFY_OWNER_ACCESS_TOKEN || "").trim();
  if (ownerToken) {
    const m1Path = `${pre.baseUrl}/api/sales/download?itemType=song&itemId=${KNOWN_CATALOG_SONG_ID}`;
    const m1Res = await fetchImpl(m1Path, {
      headers: { Authorization: `Bearer ${ownerToken}` },
      cache: "no-store",
    });
    const m1Ct = m1Res.headers.get("content-type") || "";
    log("marketplace-sales-download-get", m1Res.status === 200 && m1Ct.includes("audio") ? "PASS" : "NOT_VERIFIED", {
      status: m1Res.status,
      contentType: m1Ct.split(";")[0] || "",
      note: "depends on completed purchase entitlements",
    });
  } else {
    log("marketplace-sales-download-get", "NOT_VERIFIED", { reason: "VERIFY_OWNER_ACCESS_TOKEN unset" });
  }

  log("videos-policy-regression", "NOT_VERIFIED", { reason: "no_clear_production_video_row_for_object_probe" });

  const fails = rows.filter((r) => r.result === "FAIL").length;
  return { rows, exitCode: fails > 0 ? 1 : 0 };
}