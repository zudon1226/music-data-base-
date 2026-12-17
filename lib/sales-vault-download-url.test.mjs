/**
 * Legacy vault download URL remediation (10R.5).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const jiti = require("jiti")(import.meta.url, { alias: { "@": repoRoot } });

const vault = jiti("./sales-vault-download-url.ts");

const SONG = "11111111-1111-4111-8111-111111111111";
const BEAT = "22222222-2222-4222-8222-222222222222";
const legacyAudio = `/api/audio?path=u%2Ftrack.mp3&songId=${SONG}`;

const songRemap = vault.resolveTrustedVaultDownloadUrl({
    itemType: "song",
    itemId: SONG,
    storedDownloadUrl: legacyAudio,
});
assert.equal(songRemap.ok, true);
assert.ok(songRemap.downloadUrl.startsWith("/api/sales/download?"));
assert.equal(songRemap.remappedFromLegacy, true);

const beatMissingLicense = vault.resolveTrustedVaultDownloadUrl({
    itemType: "beat",
    itemId: BEAT,
    storedDownloadUrl: legacyAudio,
});
assert.equal(beatMissingLicense.ok, false);
assert.equal(beatMissingLicense.code, "VAULT_LICENSE_REQUIRED");

const beatOk = vault.resolveTrustedVaultDownloadUrl({
    itemType: "beat",
    itemId: BEAT,
    licenseType: "Exclusive",
    storedDownloadUrl: legacyAudio,
});
assert.equal(beatOk.ok, true);
assert.ok(beatOk.downloadUrl.includes("licenseType=Exclusive"));

const incomplete = vault.resolveTrustedVaultDownloadUrl({
    itemType: "",
    itemId: "",
    storedDownloadUrl: legacyAudio,
});
assert.equal(incomplete.ok, false);

const salesRoute = readFileSync(join(repoRoot, "app/api/sales/route.ts"), "utf8");
assert.ok(salesRoute.includes("mapSalesRowWithTrustedDownloadUrl"));
assert.ok(salesRoute.includes("resolveTrustedVaultDownloadUrl"));

const page = readFileSync(join(repoRoot, "app/page.tsx"), "utf8");
assert.ok(page.includes("resolveTrustedVaultDownloadUrl"));
assert.ok(!page.includes("isCatalogAudioApiDeliveryUrl(item.downloadUrl)"));

console.log("sales-vault-download-url.test.mjs PASS");