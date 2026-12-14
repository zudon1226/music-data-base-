import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(root, "resolved-account-role.ts"), "utf8");

assert.match(source, /export async function requireVideoUploadAccess/);
assert.match(source, /return requireCreatorUploadAccess\(userId, email\)/);

console.log("require-video-upload-access.test.mjs PASS");