/**
 * Unit tests for Production video read-only verifier (10S.10).
 */
import assert from "node:assert/strict";
import {
  NON_EXISTENT_VIDEO_ID,
  PRODUCTION_SUPABASE_PROJECT_REF,
  assessAnonStorageObjectDeny,
  assessB5PlaybackApi,
  assessB5SignedVideoBytes,
  assessB5BlockedWithoutFixture,
  assessB6MissingVideoPlayback,
  assessVideoReadonlyPreflight,
  lineLooksLikeVideoSecretLeak,
  runProductionVideoReadonlyVerifier,
  summarizePlaybackJson,
} from "./verify-production-video-readonly.mjs";

assert.equal(PRODUCTION_SUPABASE_PROJECT_REF, "aehuszoadgqtbkxsliyy");
assert.equal(NON_EXISTENT_VIDEO_ID, "00000000-0000-0000-0000-000000000001");

assert.equal(assessVideoReadonlyPreflight({}).ok, false);
assert.equal(
  assessVideoReadonlyPreflight({ VERIFY_BASE_URL: "https://www.digitalmusicdatabase.com" }).ok,
  true,
);

assert.equal(
  assessB6MissingVideoPlayback({ status: 404, summary: { code: "NOT_FOUND" } }).result,
  "PASS",
);
assert.equal(assessB6MissingVideoPlayback({ status: 200, summary: { ok: true } }).result, "FAIL");

assert.equal(
  assessB5PlaybackApi({ status: 200, summary: { ok: true } }).result,
  "PASS",
);
assert.equal(assessB5PlaybackApi({ status: 403, summary: { code: "UNAUTHORIZED" } }).result, "FAIL");

assert.equal(
  assessB5SignedVideoBytes({ headStatus: 200, contentType: "video/mp4", ftypOk: true }).result,
  "PASS",
);
assert.equal(
  assessB5SignedVideoBytes({ headStatus: 200, contentType: "application/json", ftypOk: false }).result,
  "FAIL",
);

assert.equal(assessAnonStorageObjectDeny({ status: 400 }).result, "PASS");
assert.equal(assessAnonStorageObjectDeny({ status: 200, isJsonError: true }).result, "PASS");
assert.equal(assessAnonStorageObjectDeny({ status: 200 }).result, "FAIL");

const blocked = assessB5BlockedWithoutFixture({});
assert.equal(blocked.blocked, true);
assert.ok(blocked.reasons.some((r) => r.includes("PRODUCTION_CLEAR_VIDEO_ID")));
assert.equal(assessB5BlockedWithoutFixture({ PRODUCTION_CLEAR_VIDEO_ID: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee" }).blocked, false);

const playbackSummary = summarizePlaybackJson({
  ok: true,
  signedUrl: "https://example.test/storage/v1/object/sign/videos/secret?token=abc",
  code: "X",
});
assert.equal(playbackSummary.signedUrl, "[redacted]");
assert.equal(playbackSummary.ok, true);

assert.equal(lineLooksLikeVideoSecretLeak("token=abcdefghijklmnopqrstuvwxyz0123456789ABCDEF"), true);
assert.equal(lineLooksLikeVideoSecretLeak('{"result":"PASS"}'), false);

const mockFetch = async (input, init) => {
  const url = String(input);
  if (url.includes("/playback") && url.includes(NON_EXISTENT_VIDEO_ID)) {
    return {
      status: 404,
      text: async () => JSON.stringify({ error: "Video not found.", code: "NOT_FOUND" }),
    };
  }
  throw new Error(`unexpected fetch ${url} ${init?.method}`);
};

const outcome = await runProductionVideoReadonlyVerifier(
  { VERIFY_BASE_URL: "https://www.digitalmusicdatabase.com" },
  { fetchImpl: mockFetch },
);
assert.equal(outcome.exitCode, 0);
const b6Row = outcome.rows.find((r) => r.id === "B6-missing-video-playback");
assert.equal(b6Row?.result, "PASS");
const b5GateRow = outcome.rows.find((r) => r.id === "B5-acceptance-gate");
assert.equal(b5GateRow?.result, "BLOCKED");
const b5Row = outcome.rows.find((r) => r.id === "B5-playback-api");
assert.equal(b5Row?.result, "NOT_VERIFIED");

console.log("PASS verify-production-video-readonly.test.mjs");