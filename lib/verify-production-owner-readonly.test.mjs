/**
 * Unit tests for GET-only Production owner verifier (10R.28 / 10R.32).
 */
import assert from "node:assert/strict";
import {
  ALLOWED_HTTP_METHOD,
  FOREIGN_USER_ID,
  PRODUCTION_SUPABASE_PROJECT_REF,
  assertGetOnlyMethod,
  assessAccessTokenJwtMetadata,
  assessAccessTokenJwtStructure,
  assessL2CrossUserLicensesProbe,
  assessM1EntitledSalesDownloadProbe,
  assessM2NonEntitledSalesDownloadProbe,
  assessR1RefundInventoryProbe,
  assessOwnerVerifierPreflight,
  findFirstCompletedSongPurchase,
  NON_ENTITLED_ITEM_ID,
  lineLooksLikeSecretLeak,
  normalizeOwnerAccessToken,
  readLicenseRowUserId,
  redactJsonSummary,
  runProductionOwnerReadonlyVerifier,
  summarizePurchaseStatuses,
  summarizeVisibleLicenses,
  validateServerIdentityPayload,
} from "./verify-production-owner-readonly.mjs";

const SAMPLE_ACCESS_JWT = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.sample-signature";

assert.throws(() => assertGetOnlyMethod("POST"), /Forbidden HTTP method/);
assert.throws(() => assertGetOnlyMethod("DELETE"), /Forbidden HTTP method/);
assert.equal(assertGetOnlyMethod("GET"), undefined);

const missing = assessOwnerVerifierPreflight({});
assert.equal(missing.ok, false);
assert.ok(missing.missing.includes("VERIFY_BASE_URL"));
assert.ok(missing.missing.includes("VERIFY_OWNER_ACCESS_TOKEN"));

const okPreflight = assessOwnerVerifierPreflight({
  VERIFY_BASE_URL: "https://www.digitalmusicdatabase.com",
  VERIFY_OWNER_ACCESS_TOKEN: SAMPLE_ACCESS_JWT,
});
assert.equal(okPreflight.ok, true);

assert.equal(normalizeOwnerAccessToken(`Bearer ${SAMPLE_ACCESS_JWT}`), SAMPLE_ACCESS_JWT);
assert.equal(assessAccessTokenJwtStructure(SAMPLE_ACCESS_JWT).ok, true);
const badSignatureJwt = `${SAMPLE_ACCESS_JWT.split(".").slice(0, 2).join(".")}.***invalid-b64***`;
assert.equal(assessAccessTokenJwtMetadata(badSignatureJwt).signatureDecodable, false);
assert.equal(assessAccessTokenJwtStructure("not-a-jwt").ok, false);
assert.equal(assessAccessTokenJwtStructure('{"access_token":"x"}').ok, false);

const validSigPayload =
  "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwiZXhwIjo0OTk5OTk5OTk5fQ.c2ln";
const validMeta = assessAccessTokenJwtMetadata(validSigPayload, { nowMs: 0 });
assert.equal(validMeta.jwtStructureOk, true);
assert.equal(validMeta.signatureDecodable, true);
assert.equal(validMeta.payloadDecodable, true);
assert.equal(validMeta.expired, false);

// —— M1 assessor (10S.36) ——
assert.equal(
  assessM1EntitledSalesDownloadProbe({
    status: 200,
    contentType: "audio/mpeg",
    byteLength: 1024,
    responseUrl: "https://www.digitalmusicdatabase.com/api/sales/download?itemType=song",
  }).result,
  "PASS",
);
assert.equal(
  assessM1EntitledSalesDownloadProbe({
    status: 200,
    contentType: "audio/mpeg",
    byteLength: 1,
    responseUrl: "https://evil.test/redirect",
  }).result,
  "FAIL",
);
assert.equal(assessM1EntitledSalesDownloadProbe({ status: 403, code: "PURCHASE_REQUIRED" }).result, "FAIL");

// —— R1 inventory gate (10S.36) ——
assert.equal(assessR1RefundInventoryProbe({ refundedCount: 0 }).result, "NOT_VERIFIED");
assert.ok(assessR1RefundInventoryProbe({ refundedCount: 2 }).detail.includes("refunded rows"));

// —— M2 assessor (10R.32) ——
assert.equal(
  assessM2NonEntitledSalesDownloadProbe({ status: 403, code: "PURCHASE_REQUIRED" }).result,
  "PASS",
);
assert.equal(
  assessM2NonEntitledSalesDownloadProbe({ status: 403, code: "ENTITLEMENT_REVOKED" }).result,
  "PASS",
);
assert.equal(assessM2NonEntitledSalesDownloadProbe({ status: 401, code: "UNAUTHORIZED" }).result, "PASS");
const m2InfraAssess = assessM2NonEntitledSalesDownloadProbe({
  status: 503,
  code: "SALES_STORAGE_UNAVAILABLE",
});
assert.equal(m2InfraAssess.result, "NOT_VERIFIED");
assert.equal(m2InfraAssess.detail, "infrastructure SALES_STORAGE_UNAVAILABLE");
assert.equal(
  assessM2NonEntitledSalesDownloadProbe({ status: 503, code: "OTHER" }).result,
  "FAIL",
);
assert.equal(
  assessM2NonEntitledSalesDownloadProbe({ status: 503, code: "" }).result,
  "FAIL",
);
assert.equal(
  assessM2NonEntitledSalesDownloadProbe({
    status: 200,
    contentType: "audio/mpeg",
    code: "",
  }).result,
  "FAIL",
);
assert.equal(
  assessM2NonEntitledSalesDownloadProbe({ status: 403, code: "UNEXPECTED_CODE" }).result,
  "FAIL",
);
assert.equal(assessM2NonEntitledSalesDownloadProbe({ status: 500, code: "ENTITLEMENT_CHECK_FAILED" }).result, "FAIL");

// —— L2 assessor (10R.32) ——
assert.equal(assessL2CrossUserLicensesProbe({ status: 403, requestedUserId: FOREIGN_USER_ID, body: {} }).result, "PASS");
assert.equal(
  assessL2CrossUserLicensesProbe({ status: 200, requestedUserId: FOREIGN_USER_ID, body: { licenses: [] } }).result,
  "PASS",
);
assert.equal(
  assessL2CrossUserLicensesProbe({
    status: 200,
    requestedUserId: FOREIGN_USER_ID,
    body: { licenses: [{ userId: FOREIGN_USER_ID, transactionId: "free-x" }] },
  }).result,
  "PASS",
);
assert.equal(
  assessL2CrossUserLicensesProbe({
    status: 200,
    requestedUserId: FOREIGN_USER_ID,
    body: { licenses: [{ userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }] },
  }).result,
  "FAIL",
);
assert.equal(
  assessL2CrossUserLicensesProbe({ status: 200, requestedUserId: FOREIGN_USER_ID, body: { licenses: "bad" } }).result,
  "FAIL",
);
assert.equal(
  assessL2CrossUserLicensesProbe({ status: 200, requestedUserId: FOREIGN_USER_ID, body: {} }).result,
  "FAIL",
);
assert.equal(assessL2CrossUserLicensesProbe({ status: 401, requestedUserId: FOREIGN_USER_ID, body: {} }).result, "FAIL");
assert.equal(readLicenseRowUserId({ user_id: FOREIGN_USER_ID }), FOREIGN_USER_ID);

const wrongRef = validateServerIdentityPayload({
  ok: true,
  serverProjectRef: "jzlegcbotqfzevtczwhx",
  deploymentTier: "production",
});
assert.equal(wrongRef.ok, false);

const goodRef = validateServerIdentityPayload({
  ok: true,
  serverProjectRef: PRODUCTION_SUPABASE_PROJECT_REF,
  deploymentTier: "production",
});
assert.equal(goodRef.ok, true);

assert.equal(
  summarizePurchaseStatuses([
    { status: "completed" },
    { status: "pending" },
    { status: "refunded" },
  ]).completed,
  1,
);

assert.equal(
  summarizeVisibleLicenses([
    { transactionId: "free-beat-1" },
    { transactionId: "550e8400-e29b-41d4-a716-446655440000" },
  ]).free,
  1,
);

const pick = findFirstCompletedSongPurchase([
  { status: "pending", itemType: "song", itemId: "a" },
  { status: "completed", itemType: "song", itemId: "b" },
]);
assert.equal(pick?.itemId, "b");

const redacted = redactJsonSummary({
  ok: true,
  downloadUrl: "https://example.com/secret",
  code: "OK",
  error: "short",
});
assert.equal(redacted.downloadUrl, "[redacted]");
assert.equal(redacted.code, "OK");

assert.equal(lineLooksLikeSecretLeak("Bearer eyJhbGciOiJIUzI1NiJ9.x.y"), true);
assert.equal(lineLooksLikeSecretLeak("PASS A1 /api/audio bytes=1234"), false);

let fetchCalled = false;
const blocked = await runProductionOwnerReadonlyVerifier(
  {},
  {
    fetchImpl: async () => {
      fetchCalled = true;
      return new Response("{}");
    },
  },
);
assert.equal(blocked.ranAuthenticated, false);
assert.equal(fetchCalled, false);
assert.equal(blocked.exitCode, 2);

function buildMockFetch(overrides = {}) {
  return async (url, init) => {
    const u = String(url);
    if (overrides[u]) {
      return overrides[u](u, init);
    }
    if (u.includes("supabase-server-identity")) {
      assert.equal(init?.method || "GET", ALLOWED_HTTP_METHOD);
      return new Response(
        JSON.stringify({ ok: true, serverProjectRef: PRODUCTION_SUPABASE_PROJECT_REF, deploymentTier: "production" }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (u.includes("/api/audio")) {
      if (u.includes(NON_ENTITLED_ITEM_ID)) {
        return new Response(JSON.stringify({ code: "NOT_FOUND" }), {
          status: 404,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(new Uint8Array([1, 2, 3]), {
        status: 200,
        headers: { "content-type": "audio/mpeg" },
      });
    }
    if (u.includes("/api/producers")) {
      return new Response(JSON.stringify({ beats: [], profiles: [{}] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.includes("/api/sales/download") && u.includes(NON_ENTITLED_ITEM_ID)) {
      return new Response(JSON.stringify({ code: "PURCHASE_REQUIRED" }), {
        status: 403,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.includes("/api/sales/download")) {
      return new Response(JSON.stringify({ code: "PURCHASE_REQUIRED" }), {
        status: 403,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.includes("/api/sales")) {
      return new Response(JSON.stringify({ purchases: [], vaultItems: [], cartItems: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.includes("/api/licenses") && u.includes(`userId=${FOREIGN_USER_ID}`)) {
      return new Response(JSON.stringify({ licenses: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (u.includes("/api/licenses")) {
      return new Response(JSON.stringify({ licenses: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    return new Response("{}", { status: 404 });
  };
}

const malformed = await runProductionOwnerReadonlyVerifier(
  {
    VERIFY_BASE_URL: "https://www.digitalmusicdatabase.com",
    VERIFY_OWNER_ACCESS_TOKEN: "opaque-session-token-not-a-jwt",
  },
  { fetchImpl: buildMockFetch() },
);
assert.equal(malformed.ranAuthenticated, false);
assert.equal(malformed.exitCode, 1);
assert.ok(malformed.rows.some((r) => r.id === "P0b" && r.result === "FAIL"));

const live = await runProductionOwnerReadonlyVerifier(
  {
    VERIFY_BASE_URL: "https://www.digitalmusicdatabase.com",
    VERIFY_OWNER_ACCESS_TOKEN: SAMPLE_ACCESS_JWT,
  },
  { fetchImpl: buildMockFetch() },
);
assert.equal(live.ranAuthenticated, true);
assert.ok(live.rows.some((r) => r.id === "A1" && r.result === "PASS"));
assert.ok(live.rows.some((r) => r.id === "M1" && r.result === "NOT_VERIFIED"));
assert.ok(live.rows.some((r) => r.id === "M2" && r.result === "PASS"));
assert.ok(live.rows.some((r) => r.id === "L2" && r.result === "PASS"));

const m2StorageFetch = async (url, init) => {
  const u = String(url);
  if (u.includes("/api/sales/download") && u.includes(NON_ENTITLED_ITEM_ID)) {
    return new Response(JSON.stringify({ code: "SALES_STORAGE_UNAVAILABLE", error: "unavailable" }), {
      status: 503,
      headers: { "content-type": "application/json" },
    });
  }
  return buildMockFetch()(url, init);
};
const m2Infra = await runProductionOwnerReadonlyVerifier(
  {
    VERIFY_BASE_URL: "https://www.digitalmusicdatabase.com",
    VERIFY_OWNER_ACCESS_TOKEN: SAMPLE_ACCESS_JWT,
  },
  { fetchImpl: m2StorageFetch },
);
const m2InfraRow = m2Infra.rows.find((r) => r.id === "M2");
assert.equal(m2InfraRow?.result, "NOT_VERIFIED");
assert.equal(m2InfraRow?.detail, "infrastructure SALES_STORAGE_UNAVAILABLE");
assert.equal(m2Infra.exitCode, 0);
assert.ok(!m2Infra.rows.some((r) => r.result === "FAIL"), "NOT_VERIFIED M2 must not fail the run");

const m2LeakFetch = async (url, init) => {
  const u = String(url);
  if (u.includes("/api/sales/download") && u.includes(NON_ENTITLED_ITEM_ID)) {
    return new Response(new Uint8Array([9, 9, 9]), {
      status: 200,
      headers: { "content-type": "audio/mpeg" },
    });
  }
  return buildMockFetch()(url, init);
};
const m2Leak = await runProductionOwnerReadonlyVerifier(
  {
    VERIFY_BASE_URL: "https://www.digitalmusicdatabase.com",
    VERIFY_OWNER_ACCESS_TOKEN: SAMPLE_ACCESS_JWT,
  },
  { fetchImpl: m2LeakFetch },
);
assert.ok(m2Leak.rows.some((r) => r.id === "M2" && r.result === "FAIL"));
assert.equal(m2Leak.exitCode, 1);

const l2WrongUserFetch = async (url, init) => {
  const u = String(url);
  if (u.includes(`/api/licenses`) && u.includes(`userId=${FOREIGN_USER_ID}`)) {
    return new Response(
      JSON.stringify({
        licenses: [{ userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", transactionId: "free-x" }],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }
  return buildMockFetch()(url, init);
};
const l2Fail = await runProductionOwnerReadonlyVerifier(
  {
    VERIFY_BASE_URL: "https://www.digitalmusicdatabase.com",
    VERIFY_OWNER_ACCESS_TOKEN: SAMPLE_ACCESS_JWT,
  },
  { fetchImpl: l2WrongUserFetch },
);
assert.ok(l2Fail.rows.some((r) => r.id === "L2" && r.result === "FAIL"));

const l2NonAdminFetch = async (url, init) => {
  const u = String(url);
  if (u.includes(`userId=${FOREIGN_USER_ID}`)) {
    return new Response(JSON.stringify({ error: "denied", licenses: [] }), {
      status: 403,
      headers: { "content-type": "application/json" },
    });
  }
  return buildMockFetch()(url, init);
};
const l2Deny = await runProductionOwnerReadonlyVerifier(
  {
    VERIFY_BASE_URL: "https://www.digitalmusicdatabase.com",
    VERIFY_OWNER_ACCESS_TOKEN: SAMPLE_ACCESS_JWT,
  },
  { fetchImpl: l2NonAdminFetch },
);
assert.ok(l2Deny.rows.some((r) => r.id === "L2" && r.result === "PASS"));

console.log("verify-production-owner-readonly.test.mjs PASS");