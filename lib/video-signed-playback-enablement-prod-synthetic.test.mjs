/**
 * Synthetic production-tier JWT refs only (no Production credentials).
 * Isolated process avoids supabase-config module cache from staging env.
 */
import assert from "node:assert/strict";
import { createTsJiti } from "./test-ts-jiti.mjs";

const PROD_REF = "aehuszoadgqtbkxsliyy";

function b64url(value) {
    return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function fakeLegacyJwt({ ref, role }) {
    const header = b64url({ alg: "HS256", typ: "JWT" });
    const payload = b64url({ ref, role, iss: "supabase" });
    return `${header}.${payload}.synthetic-signature`;
}

delete process.env.MDB_PREVIEW_SUPABASE_ENABLED;
delete process.env.NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED;
process.env.VERCEL_ENV = "production";
process.env.NEXT_PUBLIC_SUPABASE_URL = `https://${PROD_REF}.supabase.co`;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = fakeLegacyJwt({ ref: PROD_REF, role: "anon" });
process.env.NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY = "production";
process.env.SUPABASE_SERVICE_ROLE_KEY = fakeLegacyJwt({ ref: PROD_REF, role: "service_role" });

const jiti = createTsJiti();
const stagingServer = jiti("./video-playback-staging-server.ts");
const signedClient = jiti("./video-signed-playback-client.ts");

assert.equal(signedClient.isSignedCatalogVideoPlaybackClientEnabled(), true);
assert.equal(stagingServer.isVideoSignedPlaybackServerEnabled(), true);

console.log("video-signed-playback-enablement-prod-synthetic.test.mjs PASS");