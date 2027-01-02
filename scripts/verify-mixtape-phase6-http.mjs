#!/usr/bin/env node
/**
 * Phase 6 HTTP + Auth + Storage integration against isolated Supabase (port 55421).
 */
import ws from "ws";

globalThis.WebSocket = ws;

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import {
    applyPhase6EnvToProcess,
    assertPhase6Isolation,
    ENV_FILE,
    PHASE6_PROJECT_ID,
    supabaseStatusJson,
    writePhase6Env,
} from "./mixtape-phase6-supabase-lib.mjs";
import {
    authHeaders,
    authPayload,
    createPhase6Clients,
    loadMixtapeRoutes,
    provisionPhase6User,
    signInPhase6User,
    SYNTHETIC_MP3,
} from "./mixtape-phase6-helpers.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const evidencePath = path.join(root, "docs/audits/mixtape-phase6-http-evidence.json");
const records = [];

function record(name, ok, detail = {}) {
    records.push({ name, ok, detail });
    if (!ok) console.error(`FAIL: ${name}`, detail);
}

async function readJson(response) {
    const text = await response.text();
    try {
        return JSON.parse(text);
    } catch {
        return { raw: text };
    }
}

async function main() {
    let priorSignedUrlHttpStatus = null;
    process.env.NODE_ENV = process.env.NODE_ENV || "development";
    assertPhase6Isolation();
    if (!fs.existsSync(ENV_FILE)) {
        const status = supabaseStatusJson();
        writePhase6Env(status);
    }
    applyPhase6EnvToProcess();
    const env = {
        apiUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
        anon: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        service: process.env.SUPABASE_SERVICE_ROLE_KEY,
    };
    const { admin, anon } = createPhase6Clients(env);
    const routes = loadMixtapeRoutes();

    const artist = await provisionPhase6User(admin, { label: "artist", accountType: "artist" });
    const dj = await provisionPhase6User(admin, { label: "dj", accountType: "dj", foundingApproved: true });
    const listener = await provisionPhase6User(admin, { label: "listener", accountType: "listener" });
    const adminUser = await provisionPhase6User(admin, { label: "admin", accountType: "admin", isAdmin: true });

    const artistSession = await signInPhase6User(anon, artist.email, artist.password);
    const djSession = await signInPhase6User(anon, dj.email, dj.password);
    const listenerSession = await signInPhase6User(anon, listener.email, listener.password);
    const adminSession = await signInPhase6User(anon, adminUser.email, adminUser.password);

    const roleMatrix = [
        { label: "artist", session: artistSession, userId: artist.userId, expectCreate: true, mixtapeKind: "artist_multitrack" },
        { label: "dj", session: djSession, userId: dj.userId, expectCreate: true, mixtapeKind: "dj_continuous" },
        { label: "listener", session: listenerSession, userId: listener.userId, expectCreate: false, mixtapeKind: "artist_multitrack" },
    ];
    for (const row of roleMatrix) {
        const req = new Request("http://phase6.local/api/mixtapes", {
            method: "POST",
            headers: authHeaders(row.session),
            body: JSON.stringify(authPayload(row.userId, row.session, {
                title: `Phase6 ${row.label} mix`,
                mixtapeKind: row.mixtapeKind,
            })),
        });
        const res = await routes.mixtapesPost(req);
        record(`creator gate ${row.label} create mixtape`, row.expectCreate ? res.status === 201 : res.status === 403, { status: res.status });
    }

    const extendedRoleSpecs = [
        { label: "producer", accountType: "producer", mixtapeKind: "artist_multitrack", expectCreate: true },
        { label: "artist_pro", accountType: "artist_pro", mixtapeKind: "artist_multitrack", expectCreate: true },
        { label: "podcaster", accountType: "podcaster", mixtapeKind: "artist_multitrack", expectCreate: true },
        { label: "sound_system", accountType: "sound_system", mixtapeKind: "dj_continuous", expectCreate: true, foundingApproved: true },
    ];
    for (const spec of extendedRoleSpecs) {
        const user = await provisionPhase6User(admin, {
            label: spec.label,
            accountType: spec.accountType,
            foundingApproved: spec.foundingApproved,
        });
        const session = await signInPhase6User(anon, user.email, user.password);
        const req = new Request("http://phase6.local/api/mixtapes", {
            method: "POST",
            headers: authHeaders(session),
            body: JSON.stringify(authPayload(user.userId, session, {
                title: `Phase6 ${spec.label} gate`,
                mixtapeKind: spec.mixtapeKind,
                soundSystemName: spec.accountType === "sound_system" ? "Phase6 Sys" : undefined,
            })),
        });
        const res = await routes.mixtapesPost(req);
        record(`creator gate ${spec.label} create mixtape`, spec.expectCreate ? res.status === 201 : res.status === 403, { status: res.status });
    }
    const adminCreateReq = new Request("http://phase6.local/api/mixtapes", {
        method: "POST",
        headers: authHeaders(adminSession),
        body: JSON.stringify(authPayload(adminUser.userId, adminSession, {
            title: "Phase6 admin gate",
            mixtapeKind: "artist_multitrack",
        })),
    });
    record("creator gate administrator create mixtape", (await routes.mixtapesPost(adminCreateReq)).status === 201, {});

    const createArtistReq = new Request("http://phase6.local/api/mixtapes", {
        method: "POST",
        headers: authHeaders(artistSession),
        body: JSON.stringify(authPayload(artist.userId, artistSession, {
            title: "Phase6 Artist Mixtape",
            mixtapeKind: "artist_multitrack",
        })),
    });
    const createArtistRes = await routes.mixtapesPost(createArtistReq);
    const createArtistBody = await readJson(createArtistRes);
    const artistMixId = String(createArtistBody.mixtape?.id || "");
    record("artist mixtape created", createArtistRes.status === 201 && artistMixId.length === 36, { status: createArtistRes.status });

    const prepareReq = new Request(`http://phase6.local/api/mixtapes/${artistMixId}/uploads`, {
        method: "POST",
        headers: authHeaders(artistSession),
        body: JSON.stringify(authPayload(artist.userId, artistSession, {
            action: "prepare-track",
            fileName: "cleared-synthetic.mp3",
            contentType: "audio/mpeg",
            fileSize: SYNTHETIC_MP3.length,
        })),
    });
    const prepareRes = await routes.uploadsPost(prepareReq, { params: Promise.resolve({ id: artistMixId }) });
    const prepareBody = await readJson(prepareRes);
    const uploadUrl = String(prepareBody.signedUrl || "");
    const storagePath = String(prepareBody.storagePath || "");
    record("artist prepare-track signed upload URL", prepareRes.status === 200 && uploadUrl.length > 20, { status: prepareRes.status });

    if (uploadUrl) {
        const putRes = await fetch(uploadUrl, {
            method: "PUT",
            headers: { "Content-Type": "audio/mpeg" },
            body: SYNTHETIC_MP3,
        });
        record("storage PUT synthetic audio", putRes.ok, { status: putRes.status });
    }

    const saveTrackReq = new Request(`http://phase6.local/api/mixtapes/${artistMixId}/uploads`, {
        method: "POST",
        headers: authHeaders(artistSession),
        body: JSON.stringify(authPayload(artist.userId, artistSession, {
            action: "save-track",
            fileName: "cleared-synthetic.mp3",
            contentType: "audio/mpeg",
            fileSize: SYNTHETIC_MP3.length,
            storagePath,
            title: "Cleared Synthetic Track",
            position: 1,
            durationSeconds: 45,
            status: "published",
            producerCredits: [{ name: "Synthetic Producer", role: "producer" }],
        })),
    });
    const saveTrackRes = await routes.uploadsPost(saveTrackReq, { params: Promise.resolve({ id: artistMixId }) });
    const saveTrackBody = await readJson(saveTrackRes);
    const trackId = String(saveTrackBody.track?.id || "");
    record("artist save-track with producer credits", saveTrackRes.status === 201 && trackId.length === 36, { status: saveTrackRes.status });

    const publishReq = new Request(`http://phase6.local/api/mixtapes/${artistMixId}`, {
        method: "PATCH",
        headers: authHeaders(artistSession),
        body: JSON.stringify(authPayload(artist.userId, artistSession, { status: "published" })),
    });
    const publishRes = await routes.mixtapePatch(publishReq, { params: Promise.resolve({ id: artistMixId }) });
    record("artist mixtape published", publishRes.status === 200, { status: publishRes.status });

    const playbackReq = new Request("http://phase6.local/api/mixtapes/playback", {
        method: "POST",
        headers: authHeaders(listenerSession),
        body: JSON.stringify(authPayload(listener.userId, listenerSession, {
            action: "signed-url",
            trackId,
        })),
    });
    const playbackRes = await routes.playbackPost(playbackReq);
    const playbackBody = await readJson(playbackRes);
    const playUrl = String(playbackBody.signedUrl || playbackBody.url || "");
    record("listener playback signed URL issued", playbackRes.status === 200 && playUrl.includes("/object/sign/"), { status: playbackRes.status });

    if (playUrl) {
        const headPlay = await fetch(playUrl, { method: "GET" });
        record("playback signed URL fetch", headPlay.ok, { status: headPlay.status });
    }

    const hijackPrepare = new Request(`http://phase6.local/api/mixtapes/${artistMixId}/uploads`, {
        method: "POST",
        headers: authHeaders(listenerSession),
        body: JSON.stringify(authPayload(listener.userId, listenerSession, {
            action: "prepare-track",
            fileName: "evil.mp3",
            contentType: "audio/mpeg",
            fileSize: 1000,
        })),
    });
    const hijackRes = await routes.uploadsPost(hijackPrepare, { params: Promise.resolve({ id: artistMixId }) });
    record("cross-user upload denied", hijackRes.status === 403 || hijackRes.status === 404, { status: hijackRes.status });

    const createDjReq = new Request("http://phase6.local/api/mixtapes", {
        method: "POST",
        headers: authHeaders(djSession),
        body: JSON.stringify(authPayload(dj.userId, djSession, {
            title: "Phase6 DJ Continuous",
            mixtapeKind: "dj_continuous",
            soundSystemName: "Phase6 Sound",
        })),
    });
    const createDjRes = await routes.mixtapesPost(createDjReq);
    const createDjBody = await readJson(createDjRes);
    const djMixId = String(createDjBody.mixtape?.id || "");
    record("DJ continuous mixtape created", createDjRes.status === 201, { status: createDjRes.status });

    const djContPrepareReq = new Request(`http://phase6.local/api/mixtapes/${djMixId}/uploads`, {
        method: "POST",
        headers: authHeaders(djSession),
        body: JSON.stringify(authPayload(dj.userId, djSession, {
            action: "prepare-continuous",
            fileName: "cleared-dj-mix.mp3",
            contentType: "audio/mpeg",
            fileSize: SYNTHETIC_MP3.length,
        })),
    });
    const djContPrepareRes = await routes.uploadsPost(djContPrepareReq, { params: Promise.resolve({ id: djMixId }) });
    const djContPrepareBody = await readJson(djContPrepareRes);
    const djContUploadUrl = String(djContPrepareBody.signedUrl || "");
    const djContStoragePath = String(djContPrepareBody.storagePath || "");
    record("DJ prepare-continuous signed upload URL", djContPrepareRes.status === 200 && djContUploadUrl.length > 20, { status: djContPrepareRes.status });
    if (djContUploadUrl) {
        const djPut = await fetch(djContUploadUrl, {
            method: "PUT",
            headers: { "Content-Type": "audio/mpeg" },
            body: SYNTHETIC_MP3,
        });
        record("DJ storage PUT continuous audio", djPut.ok, { status: djPut.status });
    }
    const djContSaveReq = new Request(`http://phase6.local/api/mixtapes/${djMixId}/uploads`, {
        method: "POST",
        headers: authHeaders(djSession),
        body: JSON.stringify(authPayload(dj.userId, djSession, {
            action: "save-continuous",
            fileName: "cleared-dj-mix.mp3",
            contentType: "audio/mpeg",
            fileSize: SYNTHETIC_MP3.length,
            storagePath: djContStoragePath,
            durationSeconds: 3600,
        })),
    });
  const djContSaveRes = await routes.uploadsPost(djContSaveReq, { params: Promise.resolve({ id: djMixId }) });
    record("DJ save-continuous mix metadata", djContSaveRes.status === 200, { status: djContSaveRes.status });

    const tracklistReq = new Request(`http://phase6.local/api/mixtapes/${djMixId}/tracklist`, {
        method: "PUT",
        headers: authHeaders(djSession),
        body: JSON.stringify(authPayload(dj.userId, djSession, {
            segments: [{ segmentTitle: "Synthetic Cue 1", position: 1, startMs: 0 }],
        })),
    });
    const tracklistRes = await routes.tracklistPut(tracklistReq, { params: Promise.resolve({ id: djMixId }) });
    record("DJ tracklist saved", tracklistRes.status === 200 || tracklistRes.status === 201, { status: tracklistRes.status });

    const djOwnerPlayReq = new Request("http://phase6.local/api/mixtapes/playback", {
        method: "POST",
        headers: authHeaders(djSession),
        body: JSON.stringify(authPayload(dj.userId, djSession, {
            action: "continuous-signed-url",
            mixtapeId: djMixId,
        })),
    });
    const djOwnerPlayRes = await routes.playbackPost(djOwnerPlayReq);
    record("DJ private continuous playback (owner draft)", djOwnerPlayRes.status === 200, { status: djOwnerPlayRes.status });

    const djPublishBlocked = new Request(`http://phase6.local/api/mixtapes/${djMixId}`, {
        method: "PATCH",
        headers: authHeaders(djSession),
        body: JSON.stringify(authPayload(dj.userId, djSession, { status: "published" })),
    });
    const djPubRes = await routes.mixtapePatch(djPublishBlocked, { params: Promise.resolve({ id: djMixId }) });
    record("DJ publish without clearance rejected", djPubRes.status >= 400, { status: djPubRes.status });

    const fingerprintReq = new Request(`http://phase6.local/api/mixtapes/${djMixId}/fingerprint`, {
        method: "POST",
        headers: authHeaders(djSession),
        body: JSON.stringify(authPayload(dj.userId, djSession, {
            provider: "mock",
            durationMs: 30_000,
        })),
    });
    const fpRes = await routes.fingerprintPost(fingerprintReq, { params: Promise.resolve({ id: djMixId }) });
    const fpBody = await readJson(fpRes);
    record("mock fingerprint completed", fpRes.status === 200 && Boolean(fpBody.job), { status: fpRes.status });
    const djRow = await admin.from("mixtapes").select("copyright_review_status").eq("id", djMixId).single();
    record("mock fingerprint does not clear DJ review", djRow.data?.copyright_review_status === "pending");

    await admin.from("mixtapes").update({
        copyright_review_status: "cleared",
        rights_basis_code: "synthetic_test_fixture",
        upload_rights_basis: "rights_holder_authorized",
        allow_public_streaming: true,
    }).eq("id", djMixId);
    const djPublishCleared = new Request(`http://phase6.local/api/mixtapes/${djMixId}`, {
        method: "PATCH",
        headers: authHeaders(djSession),
        body: JSON.stringify(authPayload(dj.userId, djSession, { status: "published" })),
    });
    const djPub2 = await routes.mixtapePatch(djPublishCleared, { params: Promise.resolve({ id: djMixId }) });
    record("DJ synthetic fixture publish allowed", djPub2.status === 200, { status: djPub2.status });

    const djPublicPlayReq = new Request("http://phase6.local/api/mixtapes/playback", {
        method: "POST",
        headers: authHeaders(listenerSession),
        body: JSON.stringify(authPayload(listener.userId, listenerSession, {
            action: "continuous-signed-url",
            mixtapeId: djMixId,
        })),
    });
    const djPublicPlayRes = await routes.playbackPost(djPublicPlayReq);
    const djPublicPlayBody = await readJson(djPublicPlayRes);
    const djContinuousSignedUrl = String(djPublicPlayBody.signedUrl || "");
    record("listener DJ continuous playback signed URL", djPublicPlayRes.status === 200 && djContinuousSignedUrl.includes("/object/sign/"), { status: djPublicPlayRes.status });

    const claimReq = new Request("http://phase6.local/api/copyright/claims", {
        method: "POST",
        headers: authHeaders(listenerSession),
        body: JSON.stringify(authPayload(listener.userId, listenerSession, {
            contentType: "mixtape",
            contentId: djMixId,
            status: "open",
            evidence: { note: "phase6 claim" },
        })),
    });
    const claimRes = await routes.copyrightClaimsPost(claimReq);
    record("copyright claim HTTP", claimRes.status === 200 || claimRes.status === 201, { status: claimRes.status });

    const dmcaReq = new Request("http://phase6.local/api/dmca/notices", {
        method: "POST",
        headers: authHeaders(listenerSession),
        body: JSON.stringify(authPayload(listener.userId, listenerSession, {
            contentType: "mixtape",
            contentId: djMixId,
            noticeKind: "formal_dmca",
            submitterName: "Phase6 Agent",
            submitterEmail: "dmca@mixtape-phase6.invalid",
            noticeBody: "Synthetic DMCA notice for qualification only.",
        })),
    });
    const dmcaRes = await routes.dmcaNoticesPost(dmcaReq);
    const dmcaBody = await readJson(dmcaRes);
    const dmcaNoticeId = String(dmcaBody.notice?.id || dmcaBody.id || "");
    record("DMCA notice HTTP", (dmcaRes.status === 200 || dmcaRes.status === 201) && dmcaNoticeId.length === 36, { status: dmcaRes.status });

    const takedownReq = new Request(`http://phase6.local/api/dmca/notices/${dmcaNoticeId}`, {
        method: "PATCH",
        headers: authHeaders(adminSession),
        body: JSON.stringify(authPayload(adminUser.userId, adminSession, {
            action: "apply_takedown",
            affectedUserId: dj.userId,
        })),
    });
    const takedownRes = await routes.dmcaNoticePatch(takedownReq, { params: Promise.resolve({ id: dmcaNoticeId }) });
    record("admin apply_takedown HTTP", takedownRes.status === 200, { status: takedownRes.status });

    const postTakedownPlayReq = new Request("http://phase6.local/api/mixtapes/playback", {
        method: "POST",
        headers: authHeaders(listenerSession),
        body: JSON.stringify(authPayload(listener.userId, listenerSession, {
            action: "continuous-signed-url",
            mixtapeId: djMixId,
        })),
    });
    const postTakedownPlayRes = await routes.playbackPost(postTakedownPlayReq);
    record("DJ playback blocked after takedown (new signed URL)", postTakedownPlayRes.status === 404, { status: postTakedownPlayRes.status });

    if (djContinuousSignedUrl) {
        const priorFetch = await fetch(djContinuousSignedUrl, { method: "GET" });
        priorSignedUrlHttpStatus = priorFetch.status;
        record("prior signed URL after takedown (TTL limitation probe)", true, {
            httpStatus: priorFetch.status,
            note: "Storage signed URLs may remain valid until expiry; API layer blocks new URLs.",
        });
    }

    const unauthorizedTakedownReq = new Request(`http://phase6.local/api/dmca/notices/${dmcaNoticeId}`, {
        method: "PATCH",
        headers: authHeaders(listenerSession),
        body: JSON.stringify(authPayload(listener.userId, listenerSession, { action: "apply_takedown" })),
    });
    const unauthorizedTakedownRes = await routes.dmcaNoticePatch(unauthorizedTakedownReq, { params: Promise.resolve({ id: dmcaNoticeId }) });
    record("unauthorized admin takedown denied", unauthorizedTakedownRes.status === 403, { status: unauthorizedTakedownRes.status });

    const listenerAdminClient = createClient(env.apiUrl, env.anon, { auth: { persistSession: false } });
    await listenerAdminClient.auth.signInWithPassword({ email: listener.email, password: listener.password });
    const esc = await listenerAdminClient.from("profiles").update({ is_admin: true }).eq("user_id", listener.userId);
    const escMsg = String(esc.error?.message || "");
    const escBlocked = Boolean(esc.error)
        && (escMsg.includes("is_admin cannot be changed") || escMsg.includes("permission denied for table profiles"));
    record("listener privilege escalation blocked by RLS", escBlocked, { error: escMsg });

    const fails = records.filter((row) => !row.ok).length;
    const evidence = {
        project: PHASE6_PROJECT_ID,
        apiUrl: env.apiUrl,
        passed: records.length - fails,
        failed: fails,
        enforcementNotes: {
            priorSignedUrlHttpStatus,
            signedUrlTtlSeconds: 3600,
            interpretation: "New playback requests are denied after takedown; already-issued storage URLs may succeed until TTL.",
        },
        records,
        timestamp: new Date().toISOString(),
    };
    fs.writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`, "utf8");
    if (fails) {
        console.error(`verify-mixtape-phase6-http.mjs FAIL (${fails}/${records.length})`);
        process.exit(1);
    }
    console.log(`verify-mixtape-phase6-http.mjs PASS (${records.length} checks)`);
    console.log(`Evidence: ${evidencePath}`);
}

main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
});