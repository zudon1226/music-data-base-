import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTsJiti } from "./test-ts-jiti.mjs";

const jiti = createTsJiti();
const diagnostics = jiti("./media-log-diagnostics.ts");
const queue = jiti("./desktop-media-queue.ts");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const VIDEO_ID = "d515c819-e1a1-4332-98f4-bf9c99989fbc";
const OTHER_ID = "d04872f4-4428-4572-9aac-73564426d952";
const STORAGE_PATH = "07fdeef9-ed27-463c-82a1-9ce7aa5e0f8b/1794923969943-private-clip.mp4";
const SIGNED_URL = "https://ref.supabase.co/storage/v1/object/sign/videos/x.mp4?token=secret-token";

function captureConsole(run) {
    const lines = [];
    const original = { warn: console.warn, info: console.info, log: console.log };
    for (const method of Object.keys(original)) {
        console[method] = (...args) => lines.push({ method, text: args.map((a) => typeof a === "string" ? a : JSON.stringify(a)).join(" ") });
    }
    try { run(); } finally { Object.assign(console, original); }
    return lines;
}

// Once-per-key gate: repeated normalization of the same video warns once; it is bounded.
{
    const gate = diagnostics.createOncePerKeyGate(2);
    assert.equal(gate(VIDEO_ID), true);
    assert.equal(gate(VIDEO_ID), false);
    assert.equal(gate(` ${VIDEO_ID} `), false, "keys are trimmed");
    assert.equal(gate(""), false);
    assert.equal(gate(OTHER_ID), true);
    assert.equal(gate("third"), false, "stops recording once maxKeys distinct keys are seen");
    assert.equal(diagnostics.LOG_GATE_DEFAULT_MAX_KEYS, 500);
}

// Private-bucket catalog videos without a URL are the expected deferred-signed state, not a defect.
{
    const classify = diagnostics.classifyMissingVideoUrl;
    assert.equal(classify({ id: VIDEO_ID, storagePath: STORAGE_PATH, signedPlaybackEnabled: true }), "deferred-signed-playback");
    assert.equal(classify({ id: VIDEO_ID, storagePath: "", signedPlaybackEnabled: true }), "missing-url", "no storage object is a real defect");
    assert.equal(classify({ id: VIDEO_ID, storagePath: STORAGE_PATH, signedPlaybackEnabled: false }), "missing-url", "without signed playback it cannot play");
    assert.equal(classify({ id: "not-a-uuid", storagePath: STORAGE_PATH, signedPlaybackEnabled: true }), "missing-url");
}

// Log details never carry storage paths or URLs.
{
    const details = diagnostics.missingVideoUrlLogDetails({ id: VIDEO_ID, storagePath: STORAGE_PATH, reason: "missing-url" });
    assert.deepEqual(details, { id: VIDEO_ID, reason: "missing-url", hasStoragePath: true });
    assert.equal(JSON.stringify(details).includes(STORAGE_PATH), false);
    assert.deepEqual(diagnostics.presentFieldNames({ video_url: SIGNED_URL, playableUrl: "", cover: 3 }), ["video_url"]);
    assert.deepEqual(diagnostics.presentFieldNames({ a: "x", b: "y" }, ["b", "c"]), ["b"]);
    assert.deepEqual(diagnostics.presentFieldNames(null), []);
}

// Queue normalizer: an unplayable video warns exactly once however often it is normalized.
{
    const unplayable = { id: VIDEO_ID, title: "Broken clip", video_url: "" };
    const lines = captureConsole(() => {
        for (let i = 0; i < 25; i += 1) {
            assert.equal(queue.normalizeVideoToQueueItem(unplayable).item, null);
        }
    });
    const warnings = lines.filter((line) => line.text.includes("[media-queue] video normalize failed"));
    assert.equal(warnings.length, 1, `warned ${warnings.length} times for one video`);
    assert.match(warnings[0].text, /"hasStoragePath":false/);
}

// Queue normalizer logs for a video with a private storage path never carry the path or a signed URL.
{
    const lines = captureConsole(() => {
        for (let i = 0; i < 5; i += 1) queue.normalizeVideoToQueueItem({ id: VIDEO_ID, title: "Private clip", video_url: "", storage_path: STORAGE_PATH });
    });
    for (const line of lines) {
        assert.equal(line.text.includes(STORAGE_PATH), false, "storage path never logged");
        assert.equal(/object\/sign|token=/.test(line.text), false, "signed URL never logged");
    }
    const ok = captureConsole(() => queue.normalizeVideoToQueueItem({ id: OTHER_ID, video_url: SIGNED_URL, storage_path: STORAGE_PATH }));
    for (const line of ok) {
        assert.equal(line.text.includes(STORAGE_PATH), false);
        assert.equal(/token=secret-token/.test(line.text), false, "normalized-video info log carries no URL");
    }
}

// page.tsx wiring: the catalog warning is classified, gated, and path-free; other playback logs no longer print paths.
{
    const page = readFileSync(join(root, "app/page.tsx"), "utf8");
    const start = page.indexOf("function normalizeVideo(");
    const body = page.slice(start, page.indexOf("return {", start));
    assert.match(page, /const missingVideoUrlWarningGate = createOncePerKeyGate\(\);\nfunction normalizeVideo\(/);
    assert.match(body, /const reason = classifyMissingVideoUrl\(\{\n\s+id: canonical\.id,\n\s+storagePath: canonical\.storagePath,\n\s+signedPlaybackEnabled: isSignedCatalogVideoPlaybackClientEnabled\(\),\n\s+\}\);/);
    assert.match(body, /if \(reason === "missing-url" && missingVideoUrlWarningGate\(canonical\.id\)\) \{\n\s+console\.warn\("\[video normalize\] no playable URL", missingVideoUrlLogDetails\(/);
    assert.equal(/storage_path: canonical\.storagePath/.test(body), false);
    assert.equal(/console\.log\("VIDEO STORAGE PATH"/.test(page), false);
    const selected = page.slice(page.indexOf('console.log("[video selected]"'), page.indexOf("}));", page.indexOf('console.log("[video selected]"')));
    assert.match(selected, /hasStoragePath: Boolean\(playableVideo\.storagePath \|\| playableVideo\.storage_path\),/);
    assert.equal(/storage_path:/.test(selected), false);
    // Genuine signed-playback failures keep their diagnostic.
    assert.match(page, /console\.warn\("\[video playback\] signed URL unavailable", \{/);
}

// Every console call on the client playback/queue paths: no raw storage-path field, and any media
// source URL goes through redactSignedUrlsForLog (signed URLs carry tokens).
{
    const ALLOWED_PATH_INPUT = [
        "[video normalize] no playable URL", // path only feeds missingVideoUrlLogDetails, which reduces it to a boolean
        "AUDIO UPLOAD SIGNED PREPARE FAILED", // uploader's own new upload path; upload flow out of scope (10S.63/10S.64)
    ];
    const consoleCalls = (source) => {
        const calls = [];
        const re = /console\.(log|info|warn|error|debug)\(/g;
        let m;
        while ((m = re.exec(source))) {
            let i = m.index + m[0].length;
            let depth = 1;
            while (i < source.length && depth) {
                if (source[i] === "(") depth += 1;
                else if (source[i] === ")") depth -= 1;
                i += 1;
            }
            calls.push({ line: source.slice(0, m.index).split("\n").length, text: source.slice(m.index, i) });
        }
        return calls;
    };
    for (const [file, minimumCalls] of [["app/page.tsx", 80], ["lib/desktop-media-queue.ts", 2]]) {
        const calls = consoleCalls(readFileSync(join(root, file), "utf8"));
        assert.ok(calls.length >= minimumCalls, `${file}: console calls found (${calls.length})`);
        for (const { line, text } of calls) {
            if (ALLOWED_PATH_INPUT.some((label) => text.includes(label))) continue;
            assert.equal(
                /(^|[{,\s])(storagePath|storage_path|filePath|file_path)\s*[:,}\n]/.test(text),
                false,
                `${file}:${line} logs a raw storage path: ${text.split("\n")[0]}`,
            );
            if (/\b(currentSrc|finalVideoUrl|activeVideoPlaybackUrl)\b/.test(text)) {
                assert.match(text, /redactSignedUrlsForLog\(/, `${file}:${line} logs a media source URL without redaction: ${text.split("\n")[0]}`);
            }
        }
    }
    const page = readFileSync(join(root, "app/page.tsx"), "utf8");
    assert.match(page, /console\.error\("\[mobile video\] exact media error", redactSignedUrlsForLog\(\{[\s\S]{0,400}hasStoragePath: Boolean\(storagePath\),[\s\S]{0,400}errorCode,\s+errorMessage: media\.error\?\.message \|\| "",/);
}

console.log("media-log-diagnostics.test.mjs PASS");
