import assert from "node:assert/strict";
import { createTsJiti } from "./test-ts-jiti.mjs";

const STAGING_REF = "jzlegcbotqfzevtczwhx";

function b64url(value) {
    return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function fakeLegacyJwt({ ref, role }) {
    const header = b64url({ alg: "HS256", typ: "JWT" });
    const payload = b64url({ ...(ref ? { ref } : {}), role, iss: "supabase" });
    return `${header}.${payload}.synthetic-signature`;
}

const stagingAnon = fakeLegacyJwt({ ref: STAGING_REF, role: "anon" });
const stagingService = fakeLegacyJwt({ ref: STAGING_REF, role: "service_role" });

function withStagingPreviewEnv(fn) {
    const keys = [
        "NEXT_PUBLIC_SUPABASE_URL",
        "NEXT_PUBLIC_SUPABASE_ANON_KEY",
        "NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY",
        "MDB_PREVIEW_SUPABASE_ENABLED",
        "NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED",
        "SUPABASE_SERVICE_ROLE_KEY",
        "VERCEL_ENV",
    ];
    const prev = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    Object.assign(process.env, {
        VERCEL_ENV: "preview",
        NEXT_PUBLIC_SUPABASE_URL: `https://${STAGING_REF}.supabase.co`,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: stagingAnon,
        NEXT_PUBLIC_MDB_SUPABASE_BROWSER_IDENTITY: "preview-staging",
        MDB_PREVIEW_SUPABASE_ENABLED: "1",
        NEXT_PUBLIC_MDB_PREVIEW_SUPABASE_ENABLED: "1",
        SUPABASE_SERVICE_ROLE_KEY: stagingService,
    });
    try {
        fn();
    }
    finally {
        for (const k of keys) {
            if (prev[k] === undefined) {
                delete process.env[k];
            }
            else {
                process.env[k] = prev[k];
            }
        }
    }
}

withStagingPreviewEnv(() => {
    const jiti = createTsJiti();
    const stagingServer = jiti("./video-playback-staging-server.ts");
    const signedClient = jiti("./video-signed-playback-client.ts");
    assert.equal(stagingServer.isVideoSignedPlaybackEnabledForProjectRef(STAGING_REF), true);
    assert.equal(signedClient.isSignedCatalogVideoPlaybackClientEnabled(), true);
    assert.equal(stagingServer.isVideoSignedPlaybackServerEnabled(), true);
});

console.log("video-signed-playback-enablement.test.mjs PASS");