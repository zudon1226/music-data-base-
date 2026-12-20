import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
    MAIN_PRIVATE_MEDIA_MERGE_SHA,
    P0_4_OWNER_SHA_INSTRUCTIONS,
    verifyProductionDeployShaAncestry,
} from "./verify-production-deploy-sha-ancestry.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

test("missing deploy SHA is NOT_VERIFIED", () => {
    const outcome = verifyProductionDeployShaAncestry({ repoRoot, deployShaInput: "" });
    assert.equal(outcome.exitCode, 2);
    assert.equal(outcome.parityPass, false);
    assert.ok(P0_4_OWNER_SHA_INSTRUCTIONS.includes("Commit SHA"));
    assert.ok(P0_4_OWNER_SHA_INSTRUCTIONS.includes("Production"));
});

test("main merge tip passes private-media and verifier ancestry", () => {
    const outcome = verifyProductionDeployShaAncestry({
        repoRoot,
        deployShaInput: MAIN_PRIVATE_MEDIA_MERGE_SHA,
    });
    assert.equal(outcome.exitCode, 0);
    assert.equal(outcome.parityPass, true);
    assert.ok(outcome.deploySha.startsWith(MAIN_PRIVATE_MEDIA_MERGE_SHA));
});

test("stale production marker 6535636 fails parity vs private-media lineage", () => {
    const stale = "653563680d6f79911bd55e6174e109395c3d42e6";
    const outcome = verifyProductionDeployShaAncestry({ repoRoot, deployShaInput: stale });
    assert.equal(outcome.parityPass, false);
    assert.equal(outcome.exitCode, 1);
});