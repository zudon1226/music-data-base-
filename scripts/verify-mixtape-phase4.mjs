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

record("phase4 migration", fs.existsSync(path.join(root, "supabase/migrations/202612304000_mixtape_phase4_dmca_enforcement.sql")));
record("dmca notices API", read("app/api/dmca/notices/route.ts").includes("formal_dmca"));
record("dmca notice admin PATCH", read("app/api/dmca/notices/[id]/route.ts").includes("apply_takedown"));
record("dmca counter API", read("app/api/dmca/counter-notifications/route.ts").includes("counter-notification"));
record("copyright notifications API", fs.existsSync(path.join(root, "app/api/copyright/notifications/route.ts")));
record("repeat infringer API", fs.existsSync(path.join(root, "app/api/copyright/repeat-infringer/route.ts")));
record("licensing gate", read("lib/mixtape-publish-server.ts").includes("evaluateDjLicensingAuthorization"));
record("storage verification", read("lib/mixtape-storage-verification.ts").includes("verifyMixtapeStoredObject"));
record("upload verify action", read("app/api/mixtapes/[id]/uploads/route.ts").includes("verify-media"));
record("dmca admin panel", read("components/trust/dmca-admin-panel.tsx").includes("data-dmca-admin-panel"));

const fails = records.filter((row) => !row.ok).length;
if (fails) {
    console.error(`verify-mixtape-phase4.mjs FAIL (${fails}/${records.length})`);
    process.exit(1);
}
console.log(`verify-mixtape-phase4.mjs PASS (${records.length} checks)`);