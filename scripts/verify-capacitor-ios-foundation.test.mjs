/**
 * Static contract for dual-platform Capacitor iOS foundation checks.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const script = readFileSync(join(root, "scripts/verify-capacitor-ios-foundation.mjs"), "utf8");

assert.doesNotMatch(script, /android folder absent/);
assert.doesNotMatch(script, /No Capacitor android package/);
assert.match(script, /android folder preserved/);
assert.match(script, /Capacitor android package preserved/);

console.log("verify-capacitor-ios-foundation.test.mjs passed");