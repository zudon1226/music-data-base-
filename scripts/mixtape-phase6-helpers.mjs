import ws from "ws";

globalThis.WebSocket = ws;

import { createClient } from "@supabase/supabase-js";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { LEGAL_POLICY_VERSION } from "../lib/legal-signup-validation.mjs";

const require = createRequire(import.meta.url);
const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const jiti = require("jiti")(import.meta.url, { alias: { "@": repoRoot } });

export function createPhase6Clients(env) {
    const admin = createClient(env.apiUrl, env.service, {
        auth: { persistSession: false, autoRefreshToken: false },
    });
    const anon = createClient(env.apiUrl, env.anon, {
        auth: { persistSession: false, autoRefreshToken: false },
    });
    return { admin, anon };
}

export async function provisionPhase6User(admin, {
    label,
    accountType,
    isAdmin = false,
    foundingApproved = false,
}) {
    const email = `phase6-${label}-${Date.now()}@mixtape-phase6.invalid`;
    const password = `Phase6-${label}-Test!9`;
    const created = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
    });
    if (created.error || !created.data.user?.id) {
        throw new Error(created.error?.message || `createUser failed for ${label}`);
    }
    const userId = created.data.user.id;
    await admin.from("profiles").upsert({
        id: userId,
        user_id: userId,
        account_type: accountType,
        is_admin: isAdmin,
        display_name: label,
    });
    await admin.from("legal_acceptances").upsert({
        user_id: userId,
        policy_type: "creator_upload",
        policy_version: LEGAL_POLICY_VERSION,
        accepted_at: new Date().toISOString(),
    });
    if (foundingApproved || accountType === "dj" || accountType === "sound_system") {
        await admin.from("founding_members").upsert({
            user_id: userId,
            founding_role: accountType === "sound_system" ? "founding_sound_system" : "founding_dj",
            approval_status: "approved",
        });
    }
    if (isAdmin) {
        await admin.from("user_roles").upsert({
            user_id: userId,
            role: "admin",
            status: "active",
        });
    }
    return { userId, email, password };
}

export async function signInPhase6User(anon, email, password) {
    const session = await anon.auth.signInWithPassword({ email, password });
    if (session.error || !session.data.session) {
        throw new Error(session.error?.message || "signIn failed");
    }
    return session.data.session;
}

export function authPayload(userId, session, extra = {}) {
    return {
        ...extra,
        userId,
        accessToken: session.access_token,
        refreshToken: session.refresh_token,
    };
}

export function authHeaders(session) {
    return {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
    };
}

/** Minimal MPEG audio payload for synthetic cleared fixtures (not commercial music). */
export const SYNTHETIC_MP3 = Buffer.from(
    "4944330300000000000022005449543200000000546573740000000000000000000000000000FFFB9000",
    "hex",
);

export function loadMixtapeRoutes() {
    return {
        mixtapesPost: jiti("../app/api/mixtapes/route.ts").POST,
        mixtapePatch: jiti("../app/api/mixtapes/[id]/route.ts").PATCH,
        mixtapeGet: jiti("../app/api/mixtapes/[id]/route.ts").GET,
        uploadsPost: jiti("../app/api/mixtapes/[id]/uploads/route.ts").POST,
        playbackPost: jiti("../app/api/mixtapes/playback/route.ts").POST,
        fingerprintPost: jiti("../app/api/mixtapes/[id]/fingerprint/route.ts").POST,
        copyrightClaimsPost: jiti("../app/api/copyright/claims/route.ts").POST,
        dmcaNoticesPost: jiti("../app/api/dmca/notices/route.ts").POST,
        dmcaNoticePatch: jiti("../app/api/dmca/notices/[id]/route.ts").PATCH,
        tracklistPut: jiti("../app/api/mixtapes/[id]/tracklist/route.ts").PUT,
    };
}