import assert from "node:assert/strict";
import {
    canRecordRepeatInfringerViolation,
    recommendedEnforcementAction,
} from "./repeat-infringer-policy.ts";

assert.equal(canRecordRepeatInfringerViolation({ sourceType: "copyright_claim", sourceStatus: "open" }), false);
assert.equal(canRecordRepeatInfringerViolation({ sourceType: "copyright_claim", sourceStatus: "upheld" }), true);
assert.equal(canRecordRepeatInfringerViolation({ sourceType: "dmca_notice", sourceStatus: "actioned" }), true);
assert.equal(recommendedEnforcementAction(3), "suspension");

console.log("repeat-infringer-policy.test.mjs PASS");