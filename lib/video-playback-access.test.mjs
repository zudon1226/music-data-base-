/**
 * Staging video signed-playback access tests (no database).
 * Run: node lib/video-playback-access.test.mjs
 */
import assert from "node:assert/strict";
import { evaluateVideoSignedPlaybackAccess } from "./video-playback-access.ts";

const OWNER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const anon = { userId: "", isAdmin: false };
const ownerViewer = { userId: OWNER, isAdmin: false };
const otherViewer = { userId: OTHER, isAdmin: false };
const adminViewer = { userId: OTHER, isAdmin: true };

function video(overrides = {}) {
    return {
        id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        user_id: OWNER,
        moderation_state: "clear",
        ...overrides,
    };
}

const publicAnon = evaluateVideoSignedPlaybackAccess(video(), anon);
assert.equal(publicAnon.ok, true);
assert.equal(publicAnon.accessMode, "public_catalog");

const holdAnon = evaluateVideoSignedPlaybackAccess(
    video({ moderation_state: "takedown_pending" }),
    anon,
);
assert.equal(holdAnon.ok, false);

const holdOwner = evaluateVideoSignedPlaybackAccess(
    video({ moderation_state: "takedown_pending" }),
    ownerViewer,
);
assert.equal(holdOwner.ok, true);
assert.equal(holdOwner.accessMode, "owner_or_admin");

const holdOther = evaluateVideoSignedPlaybackAccess(
    video({ moderation_state: "takedown_pending" }),
    otherViewer,
);
assert.equal(holdOther.ok, false);

const holdAdmin = evaluateVideoSignedPlaybackAccess(
    video({ moderation_state: "takedown_pending" }),
    adminViewer,
);
assert.equal(holdAdmin.ok, true);

const missing = evaluateVideoSignedPlaybackAccess(null, anon);
assert.equal(missing.ok, false);

console.log("video-playback-access.test.mjs: all assertions passed");