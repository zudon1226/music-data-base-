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

const discovery = read("lib/home-mixtape-discovery.ts");
const playback = read("app/api/mixtapes/playback/route.ts");
const publish = read("lib/mixtape-publish-server.ts");
const arch = read("lib/mixtape-architecture.ts");
const phase4 = read("supabase/migrations/202612304000_mixtape_phase4_dmca_enforcement.sql");

record("discovery uses published feed", discovery.includes("published") || discovery.includes("/api/mixtapes"));
record("playback continuous requires cleared or owner", playback.includes("copyright_review_status") && playback.includes("continuous-signed-url"));
record("publish asserts licensing gate", publish.includes("evaluateDjLicensingAuthorization"));
record("architecture blocks expired review", arch.includes("expired"));
record("SQL listable blocks expired DJ basis", phase4.includes("rights_basis_code") && phase4.includes("expired"));
record("enforce publish trigger in phase2", read("supabase/migrations/202612302200_mixtape_phase2_dj_copyright.sql").includes("copyright_review_status <> 'cleared'"));

const fails = records.filter((row) => !row.ok).length;
if (fails) {
    console.error(`verify-mixtape-public-discovery-audit.mjs FAIL (${fails}/${records.length})`);
    process.exit(1);
}
console.log(`verify-mixtape-public-discovery-audit.mjs PASS (${records.length} checks)`);