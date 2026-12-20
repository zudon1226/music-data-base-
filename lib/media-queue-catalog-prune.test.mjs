import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const page = readFileSync(join(root, "app/page.tsx"), "utf8");
const hook = readFileSync(join(root, "lib/use-desktop-media-queue.ts"), "utf8");

function functionBody(source, signature) {
    const start = source.indexOf(signature);
    assert.ok(start >= 0, `${signature} not found`);
    let index = source.indexOf("{", start);
    let depth = 0;
    for (; index < source.length; index += 1) {
        if (source[index] === "{") depth += 1;
        else if (source[index] === "}") {
            depth -= 1;
            if (depth === 0) return source.slice(start, index + 1);
        }
    }
    throw new Error(`${signature}: unbalanced braces`);
}

// Each catalog loader closes over a stale copy of the other media type, so it may only
// prune the type it just loaded. Pruning both wiped the hydrated queue after a reload.
const songLoader = functionBody(page, "async function reloadSongLibraryFromSupabase(");
const songPrunes = songLoader.match(/pruneCatalogOrphans\([^)]*\)/g) || [];
assert.deepEqual(songPrunes, ["pruneCatalogOrphans(catalog.songIds, null)"]);

const videoLoader = functionBody(page, "async function reloadVideoLibraryFromSupabase(");
const videoPrunes = videoLoader.match(/pruneCatalogOrphans\([^)]*\)/g) || [];
assert.deepEqual(videoPrunes, ["pruneCatalogOrphans(null, catalog.videoIds)"]);

assert.equal((page.match(/pruneCatalogOrphans\(/g) || []).length, 2, "no other queue prune call sites");

const pruneBody = functionBody(hook, "const pruneCatalogOrphans = useCallback(");
assert.match(pruneBody, /validSongIds: Set<string> \| null, validVideoIds: Set<string> \| null/);
assert.match(pruneBody, /return validIds \? validIds\.has\(id\) : true;/);

console.log("media-queue-catalog-prune.test.mjs PASS");
