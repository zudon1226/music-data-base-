import assert from "node:assert/strict";
import { createTsJiti } from "./test-ts-jiti.mjs";

const jiti = createTsJiti();
const { capabilityRolesForApprovedFoundingMember } = jiti("./approved-founding-creator-capabilities.ts");

assert.deepEqual(
    capabilityRolesForApprovedFoundingMember({
        approval_status: "approved",
        founding_role: "founding_artist",
        social_link: "mdb_signup_account_type=listener",
    }),
    ["founding_artist", "artist"],
);

console.log("approved-founding-creator-capabilities.test.mjs passed");