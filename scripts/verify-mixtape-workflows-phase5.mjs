/**
 * Phase 5 workflow surface audit (static). Live E2E requires disposable DB + dev server.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const exists = (rel) => fs.existsSync(path.join(root, rel));
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const records = [];
function record(name, ok) {
    records.push({ name, ok });
    if (!ok) console.error(`FAIL: ${name}`);
}

record("artist mixtape studio page", exists("app/mixtape-studio/page.tsx"));
record("DJ studio page", exists("app/dj-studio/page.tsx"));
record("mixtape studio component", read("components/mixtapes/mixtape-studio.tsx").includes("dj_continuous"));
record("mixtapes CRUD API", exists("app/api/mixtapes/route.ts"));
record("mixtape uploads API", exists("app/api/mixtapes/[id]/uploads/route.ts"));
record("tracklist API", exists("app/api/mixtapes/[id]/tracklist/route.ts"));
record("copyright claims API", exists("app/api/copyright/claims/route.ts"));
record("copyright claim disputes", exists("app/api/copyright/claims/[id]/route.ts"));
record("DMCA notices API", exists("app/api/dmca/notices/route.ts"));
record("DMCA counter-notifications API", exists("app/api/dmca/counter-notifications/route.ts"));
record("repeat-infringer API", exists("app/api/copyright/repeat-infringer/route.ts"));
record("rights-holder authorizations panel", read("components/dashboard/rights-holder-authorizations-panel.tsx").length > 100);
record("DMCA admin panel", read("components/trust/dmca-admin-panel.tsx").includes("data-dmca-admin-panel"));
record("creator studio mixtape entry", read("components/studio/creator-studio-upload-chrome.tsx").includes("data-upload-mixtape-entry"));

const publishServer = read("lib/mixtape-publish-server.ts");
record("artist publish path", publishServer.includes("artist_multitrack"));
record("DJ publish licensing gate", publishServer.includes("evaluateDjLicensingAuthorization"));

const fails = records.filter((row) => !row.ok).length;
if (fails) {
    console.error(`verify-mixtape-workflows-phase5.mjs FAIL (${fails}/${records.length})`);
    process.exit(1);
}
console.log(`verify-mixtape-workflows-phase5.mjs PASS (${records.length} checks)`);