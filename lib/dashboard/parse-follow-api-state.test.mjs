import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const jiti = require("jiti")(import.meta.url);
const { parseFollowApiState } = jiti("./parse-follow-api-state.ts");

test("parseFollowApiState maps follow API fields", () => {
    assert.deepEqual(parseFollowApiState({ isFollowing: true, isMutual: true, followerCount: 12 }), {
        isFollowing: true,
        isMutual: true,
        followerCount: 12,
    });
});

test("parseFollowApiState tolerates missing input", () => {
    assert.deepEqual(parseFollowApiState(null), {
        isFollowing: false,
        isMutual: false,
        followerCount: 0,
    });
});