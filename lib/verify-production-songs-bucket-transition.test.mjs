/**
 * Unit tests — Production songs bucket transition verifier (10S.14).
 */
import assert from "node:assert/strict";
import {
  assessAnonSongsStorageDeny,
  assessProductionApiAudio,
  assessServiceRoleSongsObject,
  audioMagicOk,
  lineLooksLikeSongsProbeLeak,
  PRODUCTION_SUPABASE_PROJECT_REF,
  runProductionSongsBucketTransitionVerifier,
} from "./verify-production-songs-bucket-transition.mjs";

assert.equal(PRODUCTION_SUPABASE_PROJECT_REF, "aehuszoadgqtbkxsliyy");

assert.equal(
  assessAnonSongsStorageDeny({ status: 400, expectPrivate: true }).result,
  "PASS",
);
assert.equal(
  assessAnonSongsStorageDeny({ status: 200, contentType: "audio/mpeg", expectPrivate: true }).result,
  "FAIL",
);
assert.equal(
  assessAnonSongsStorageDeny({ status: 200, contentType: "audio/mpeg", expectPrivate: false }).result,
  "NOT_VERIFIED",
);

assert.equal(assessServiceRoleSongsObject({ status: 200, hint: "binary" }).result, "PASS");
assert.equal(
  assessProductionApiAudio({ status: 200, contentType: "audio/mpeg", magicOk: true }).result,
  "PASS",
);

const id3 = Buffer.from([0x49, 0x44, 0x33, 0x00]);
assert.equal(audioMagicOk(id3), true);

assert.equal(lineLooksLikeSongsProbeLeak('{"id":"x"}'), false);
assert.equal(lineLooksLikeSongsProbeLeak("object/public/songs/user/x.mp3"), true);

const mockFetch = async (input, init) => {
  const u = String(input);
  const method = init?.method || "GET";
  if (u.includes("/api/audio")) {
    return {
      status: 200,
      headers: { get: (k) => (k === "content-type" ? "audio/mpeg" : "") },
      arrayBuffer: async () => Buffer.from([0x49, 0x44, 0x33, 0x04]),
    };
  }
  throw new Error(`unexpected ${method} ${u}`);
};

const outcome = await runProductionSongsBucketTransitionVerifier(
  {
    NEXT_PUBLIC_SUPABASE_URL: "https://aehuszoadgqtbkxsliyy.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon",
    SUPABASE_SERVICE_ROLE_KEY: "svc",
    VERIFY_BASE_URL: "https://www.digitalmusicdatabase.com",
  },
  { fetchImpl: mockFetch },
);
assert.equal(outcome.rows.find((r) => r.id === "production-api-audio-clear-song")?.result, "PASS");

console.log("PASS verify-production-songs-bucket-transition.test.mjs");