import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const records = [];
function record(name, ok) {
    records.push({ name, ok });
    if (!ok) console.error(`FAIL: ${name}`);
}

record("mixtape uploads API", read("app/api/mixtapes/[id]/uploads/route.ts").includes("prepare-continuous"));
record("continuous storage path helper", read("lib/mixtape-validation.ts").includes("buildMixtapeContinuousStoragePath"));
record("continuous playback action", read("app/api/mixtapes/playback/route.ts").includes("continuous-signed-url"));
record("upload client progress", read("lib/mixtape-upload-client.ts").includes("onProgress"));
record("studio media upload UI", read("components/mixtapes/mixtape-studio.tsx").includes("data-mixtape-media-upload"));
record("copyright claims PATCH", fs.existsSync(path.join(root, "app/api/copyright/claims/[id]/route.ts")));
record("copyright disputes API", fs.existsSync(path.join(root, "app/api/copyright/disputes/route.ts")));
record("claims bridge", read("lib/copyright-claims-bridge.ts").includes("mapDbCopyrightClaimRow"));
record("page uses server claims", read("app/page.tsx").includes("refreshCopyrightClaimsFromServer"));
record("rights holder API", fs.existsSync(path.join(root, "app/api/rights-holders/route.ts")));
record("rights holder dashboard panel", read("components/dashboard/rights-holder-authorizations-panel.tsx").includes("data-rights-holder-panel"));
record("manual fingerprint corrections", read("lib/content-fingerprint.ts").includes("applyManualMatchCorrections"));
record("disposable db runner", fs.existsSync(path.join(root, "scripts/run-mixtape-disposable-db.mjs")));

const fails = records.filter((row) => !row.ok).length;
if (fails) {
    console.error(`verify-mixtape-phase3.mjs FAIL (${fails}/${records.length})`);
    process.exit(1);
}
console.log(`verify-mixtape-phase3.mjs PASS (${records.length} checks)`);