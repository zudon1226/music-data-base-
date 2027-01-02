import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const jiti = require("jiti")(import.meta.url);
const { assertMixtapePublishAllowed } = jiti("./mixtape-publish-server.ts");

const djBlocked = assertMixtapePublishAllowed({
    mixtape_kind: "dj_continuous",
    copyright_review_status: "pending",
    upload_rights_basis: "pending_review",
    allow_public_streaming: false,
});
assert.equal(djBlocked.ok, false);

const artistOk = assertMixtapePublishAllowed({
    mixtape_kind: "artist_multitrack",
    copyright_review_status: "not_required",
    upload_rights_basis: "creator_attestation",
});
assert.equal(artistOk.ok, true);

console.log("mixtape-publish-server.test.mjs PASS");