import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTsJiti } from "./test-ts-jiti.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { createVideoViewSession } = createTsJiti()("./video-view-session.ts");

const A = "d04872f4-4428-4572-9aac-73564426d952";
const B = "d515c819-e1a1-4332-98f4-bf9c99989fbc";

// Replays the 10S.64 device sequence: A, B, B again ~2 s later (signed URL still loading), A, A again ~3 s later, B.
// Before: 6 view updates for 4 plays. Now: exactly one per play.
{
    const session = createVideoViewSession();
    const updates = [A, B, B, A, A, B].filter((id) => session.shouldCountPlay(id));
    assert.deepEqual(updates, [A, B, A, B]);
}

// Repeated selection, re-render or retry inside one session never counts again.
{
    const session = createVideoViewSession();
    assert.equal(session.shouldCountPlay(A), true);
    for (let i = 0; i < 5; i += 1) assert.equal(session.shouldCountPlay(A), false);
    assert.equal(session.activeVideoId, A);
}

// A genuinely separate play counts again: after the video ended, after other media took over, or after another video.
{
    const session = createVideoViewSession();
    assert.equal(session.shouldCountPlay(A), true);
    session.end(A);
    assert.equal(session.shouldCountPlay(A), true, "replay after ended");
    session.end();
    assert.equal(session.shouldCountPlay(A), true, "play after other media took over");
    assert.equal(session.shouldCountPlay(B), true, "switch to another video");
    assert.equal(session.shouldCountPlay(A), true, "switch back");
}

// Ending a different video's session does not end the active one; empty IDs never count.
{
    const session = createVideoViewSession();
    session.shouldCountPlay(A);
    session.end(B);
    assert.equal(session.shouldCountPlay(A), false);
    assert.equal(session.shouldCountPlay(""), false);
    assert.equal(session.shouldCountPlay("   "), false);
}

// Sessions are per page instance.
{
    const first = createVideoViewSession();
    const second = createVideoViewSession();
    first.shouldCountPlay(A);
    assert.equal(second.shouldCountPlay(A), true);
}

// page.tsx wiring: the PATCH and the optimistic +1 are both gated on the session; the session ends on
// video end and whenever the active media stops being this video.
const page = readFileSync(join(root, "app/page.tsx"), "utf8");
const playVideo = page.slice(page.indexOf("    function playVideo("), page.indexOf("    function playAdjacentVideo("));
assert.match(playVideo, /const countsAsView = !podcastEpisode && videoViewSessionRef\.current\.shouldCountPlay\(playableVideo\.id\);/);
assert.match(playVideo, /const nextViews = countsAsView \? \(playableVideo\.views \|\| 0\) \+ 1 : \(playableVideo\.views \|\| 0\);/);
assert.match(playVideo, /if \(!countsAsView\) \{\s*return;\s*\}\s*desktopActionFetch\(`\/api\/videos\/\$\{encodeURIComponent\(playableVideo\.id\)\}`, \{/);
assert.equal((playVideo.match(/method: "PATCH"/g) || []).length, 1, "one PATCH call site in playVideo");
assert.equal((page.match(/body: JSON\.stringify\(\{ views: nextViews \}\)/g) || []).length, 1, "no other view-update caller");
assert.match(page, /function handleVideoEnded\(\) \{\s*videoViewSessionRef\.current\.end\(activeVideo\?\.id\);/);
assert.match(page, /if \(activeMediaType !== "video" \|\| activeVideo\?\.id !== session\.activeVideoId\) \{\s*session\.end\(\);/);
const missingUrlReturn = playVideo.indexOf('if (playStart.kind === "missing-url")');
assert.ok(missingUrlReturn >= 0 && missingUrlReturn < playVideo.indexOf("shouldCountPlay("), "a failed start never opens a session");

console.log("video-view-session.test.mjs PASS");
