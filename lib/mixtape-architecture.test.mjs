import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const jiti = require("jiti")(import.meta.url);
const {
    defaultArtistMultitrackPublishPolicy,
    defaultDjContinuousPublishPolicy,
    evaluateMixtapePublishGate,
} = jiti("./mixtape-architecture.ts");

const djDefault = defaultDjContinuousPublishPolicy();
assert.equal(djDefault.allowPublicStreaming, false);
assert.equal(djDefault.allowDownload, false);
assert.equal(djDefault.allowMonetization, false);
assert.equal(djDefault.copyrightReviewStatus, "pending");

const djBlocked = evaluateMixtapePublishGate(djDefault);
assert.equal(djBlocked.allowed, false);
assert.equal(djBlocked.code, "DJ_RIGHTS_BASIS_UNVERIFIED");

const djCleared = evaluateMixtapePublishGate({
    ...djDefault,
    hasVerifiedRightsBasis: true,
    copyrightReviewStatus: "cleared",
    allowPublicStreaming: true,
});
assert.equal(djCleared.allowed, true);

const artist = defaultArtistMultitrackPublishPolicy();
assert.equal(evaluateMixtapePublishGate(artist).allowed, true);

const monetizeAttempt = evaluateMixtapePublishGate({
    ...artist,
    allowMonetization: true,
});
assert.equal(monetizeAttempt.allowed, false);
assert.equal(monetizeAttempt.code, "BETA_MONETIZATION_LOCKED");

console.log("mixtape-architecture.test.mjs: PASS");