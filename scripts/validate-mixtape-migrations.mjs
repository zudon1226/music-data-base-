import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = path.join(root, "supabase/migrations");
const required = [
    "202611181000_mixtape_phase1_foundation.sql",
    "202612302200_mixtape_phase2_dj_copyright.sql",
];

const phase1Markers = ["mixtapes", "founding_dj", "can_create_mixtapes"];
const phase2Markers = [
    "mixtape_kind",
    "sound_system",
    "copyright_claims",
    "content_fingerprint_jobs",
    "catalog_recording_dj_authorizations",
    "mixtape_is_publicly_listable",
];

function checkMarkers(name, sql, markers) {
    let localFails = 0;
    for (const marker of markers) {
        if (!sql.includes(marker)) {
            console.error(`${name}: missing marker ${marker}`);
            localFails += 1;
        }
    }
    return localFails;
}

let fails = 0;
for (const name of required) {
    const filePath = path.join(migrationsDir, name);
    if (!fs.existsSync(filePath)) {
        console.error(`MISSING migration: ${name}`);
        fails += 1;
        continue;
    }
    const sql = fs.readFileSync(filePath, "utf8");
    if (name.includes("phase1")) {
        fails += checkMarkers(name, sql, phase1Markers);
    }
    else {
        fails += checkMarkers(name, sql, phase2Markers);
    }
}

if (fails) {
    console.error(`validate-mixtape-migrations.mjs FAIL (${fails})`);
    process.exit(1);
}
console.log("validate-mixtape-migrations.mjs PASS");