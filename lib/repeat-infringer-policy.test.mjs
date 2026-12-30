import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const jiti = require("jiti")(import.meta.url);
const {
    canRecordRepeatInfringerViolation,
    recommendedEnforcementAction,
} = jiti("./repeat-infringer-policy.ts");

assert.equal(canRecordRepeatInfringerViolation({ sourceType: "copyright_claim", sourceStatus: "open" }), false);
assert.equal(canRecordRepeatInfringerViolation({ sourceType: "copyright_claim", sourceStatus: "upheld" }), true);
assert.equal(canRecordRepeatInfringerViolation({ sourceType: "dmca_notice", sourceStatus: "actioned" }), true);
assert.equal(recommendedEnforcementAction(3), "suspension");

console.log("repeat-infringer-policy.test.mjs PASS");