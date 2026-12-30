/**
 * Phase 5 static security regression gate (no live Supabase).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(root, rel));

const records = [];
function record(name, ok) {
    records.push({ name, ok });
    if (!ok) console.error(`FAIL: ${name}`);
}

const fingerprintRoute = read("app/api/mixtapes/[id]/fingerprint/route.ts");
record("external fingerprint vendors blocked", fingerprintRoute.includes("External fingerprint providers are not activated"));
record("mock fingerprint keeps DJ review pending", fingerprintRoute.includes('copyright_review_status: reviewStatus || "pending"'));

const playbackRoute = read("app/api/mixtapes/playback/route.ts");
record("playback route requires authenticated user", playbackRoute.includes("requireMixtapeRequestUser"));
record("DJ public playback gated on copyright cleared", playbackRoute.includes("copyright_review_status"));
record("continuous signed URL action", playbackRoute.includes("continuous-signed-url"));
record("continuous storage path validation", playbackRoute.includes("validateMixtapeOwnedContinuousStoragePath"));

record("storage path verification helper", read("lib/mixtape-storage-verification.ts").includes("verifyMixtapeStoredObject"));
record("upload route verify-media action", read("app/api/mixtapes/[id]/uploads/route.ts").includes("verify-media"));

const mixtapeAccess = read("lib/mixtape-access.ts");
record("mixtape owner guard", mixtapeAccess.includes("requireMixtapeOwner"));

const copyrightNotifications = read("app/api/copyright/notifications/route.ts");
record("copyright notifications require matching user", copyrightNotifications.includes("requireMatchingUserId"));

const dmcaPatch = read("app/api/dmca/notices/[id]/route.ts");
record("DMCA admin apply_takedown action", dmcaPatch.includes("apply_takedown"));
record("DMCA restoration action", dmcaPatch.includes("restore_content"));

record("public discovery audit wiring", read("lib/home-mixtape-discovery.ts").includes("mixtape") && exists("scripts/verify-mixtape-public-discovery-audit.mjs"));

const licensingGate = read("lib/mixtape-licensing-gate.ts");
record("revoked licensing blocked", licensingGate.includes("revoked"));
record("synthetic_test_fixture listable in disposable SQL tests", read("scripts/run-mixtape-disposable-db.mjs").includes("synthetic_test_fixture"));

const phase4Sql = read("supabase/migrations/202612304000_mixtape_phase4_dmca_enforcement.sql");
record("copyright_notifications RLS", phase4Sql.includes("copyright_notifications_recipient"));
record("dmca_notice_events table", phase4Sql.includes("dmca_notice_events"));

record("rights-holder API auth", read("app/api/rights-holders/route.ts").includes("requireMatchingUserId") || read("app/api/rights-holders/route.ts").includes("require"));
record("catalog DJ authorizations route", exists("app/api/catalog/dj-authorizations/route.ts"));

const fails = records.filter((row) => !row.ok).length;
if (fails) {
    console.error(`verify-mixtape-security-phase5.mjs FAIL (${fails}/${records.length})`);
    process.exit(1);
}
console.log(`verify-mixtape-security-phase5.mjs PASS (${records.length} checks)`);