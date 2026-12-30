import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const jiti = require("jiti")(import.meta.url);
const { runMockFingerprintJob } = jiti("./content-fingerprint.ts");
const { evaluateDjLicensingAuthorization } = jiti("./mixtape-licensing-gate.ts");
const { assertMixtapePublishAllowed } = jiti("./mixtape-publish-server.ts");

const mockJob = await runMockFingerprintJob({
    contentType: "mixtape",
    contentId: "00000000-0000-4000-8000-000000000099",
    durationMs: 20_000,
});
assert.equal(mockJob.provider, "mock");
assert.ok(mockJob.matches.length > 0, "mock matches are advisory only");

assert.equal(
    evaluateDjLicensingAuthorization({
        copyright_review_status: "cleared",
        rights_basis_code: "revoked",
    }).ok,
    false,
    "revoked rights basis must not clear publication",
);
assert.equal(
    evaluateDjLicensingAuthorization({
        copyright_review_status: "pending",
        rights_basis_code: "label_auth",
    }).ok,
    false,
    "mock fingerprint / pending review must not clear publication",
);

const djWithMatchesStillPending = assertMixtapePublishAllowed({
    mixtape_kind: "dj_continuous",
    copyright_review_status: "pending",
    upload_rights_basis: "pending_review",
    allow_public_streaming: false,
});
assert.equal(djWithMatchesStillPending.ok, false);

console.log("mixtape-security-phase5.test.mjs PASS");