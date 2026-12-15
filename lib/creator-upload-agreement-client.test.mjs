import assert from "node:assert/strict";
import { createTsJiti } from "./test-ts-jiti.mjs";

const jiti = createTsJiti();
const { hasCurrentCreatorUploadAcceptance } = jiti("./creator-upload-agreement-client.ts");
const { CREATOR_UPLOAD_AGREEMENT_POLICY_VERSION } = jiti("./creator-upload-agreement-ui.ts");

assert.equal(hasCurrentCreatorUploadAcceptance([]), false);
assert.equal(
    hasCurrentCreatorUploadAcceptance([
        { policy_type: "creator_upload", policy_version: CREATOR_UPLOAD_AGREEMENT_POLICY_VERSION },
    ]),
    true,
);

console.log("creator-upload-agreement-client.test.mjs passed");