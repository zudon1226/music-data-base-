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

record("phase2 migration present", fs.existsSync(path.join(root, "supabase/migrations/202612302200_mixtape_phase2_dj_copyright.sql")));
record("mixtape POST route", read("app/api/mixtapes/route.ts").includes("mixtape_kind"));
record("mixtape PATCH route", read("app/api/mixtapes/[id]/route.ts").includes("assertMixtapePublishAllowed"));
record("tracklist API", read("app/api/mixtapes/[id]/tracklist/route.ts").includes("mixtape_tracklist_segments"));
record("fingerprint API mock only", read("app/api/mixtapes/[id]/fingerprint/route.ts").includes('provider !== "mock"'));
record("copyright claims API", read("app/api/copyright/claims/route.ts").includes("copyright_claims"));
record("dj catalog authorization API", read("app/api/catalog/dj-authorizations/route.ts").includes("scope_recording"));
record("mixtape studio UI", read("components/mixtapes/mixtape-studio.tsx").includes("data-mixtape-studio"));
record("dj studio page", read("app/dj-studio/page.tsx").includes("dj_continuous"));
record("artist mixtape studio page", read("app/mixtape-studio/page.tsx").includes("artist_multitrack"));
record("upload mixtape chrome links", read("components/studio/creator-studio-upload-chrome.tsx").includes("data-upload-mixtape-entry"));
record("dj signup type", read("lib/signup-account-type.ts").includes('"dj"'));
record("nav canMixtapeStudio", read("lib/role-based-navigation.ts").includes("canMixtapeStudio"));
record("mock fingerprint lib", read("lib/content-fingerprint.ts").includes("runMockFingerprintJob"));
record("publish server gate", read("lib/mixtape-publish-server.ts").includes("evaluateMixtapePublishGate"));

const fails = records.filter((row) => !row.ok).length;
if (fails) {
    console.error(`verify-mixtape-phase2.mjs FAIL (${fails}/${records.length})`);
    process.exit(1);
}
console.log(`verify-mixtape-phase2.mjs PASS (${records.length} checks)`);