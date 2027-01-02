import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const jiti = require("jiti")(import.meta.url);
const { evaluateDjLicensingAuthorization } = jiti("./mixtape-licensing-gate.ts");

assert.equal(evaluateDjLicensingAuthorization({
    copyright_review_status: "cleared",
    rights_basis_code: "platform_license",
}).ok, true);

assert.equal(evaluateDjLicensingAuthorization({
    copyright_review_status: "cleared",
    rights_basis_code: "revoked",
}).ok, false);

assert.equal(evaluateDjLicensingAuthorization({
    copyright_review_status: "cleared",
    rights_basis_code: "label_auth",
    rights_basis_expires_at: new Date(Date.now() - 1000).toISOString(),
}).ok, false);

console.log("mixtape-licensing-gate.test.mjs PASS");