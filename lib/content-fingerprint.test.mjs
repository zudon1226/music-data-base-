import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const jiti = require("jiti")(import.meta.url);
const {
    planFingerprintSegments,
    runFingerprintJob,
    runMockFingerprintJob,
} = jiti("./content-fingerprint.ts");

const segments = planFingerprintSegments(45_000, 10_000);
assert.ok(segments.length >= 4);

const job = await runMockFingerprintJob({
    contentType: "mixtape",
    contentId: "00000000-0000-4000-8000-000000000001",
    durationMs: 30_000,
});
assert.equal(job.provider, "mock");
assert.ok(job.matches.length > 0);

await assert.rejects(
    () => runFingerprintJob("acrcloud", {
        contentType: "mixtape",
        contentId: "00000000-0000-4000-8000-000000000001",
        durationMs: 10_000,
    }),
    /not activated/,
);

console.log("content-fingerprint.test.mjs PASS");