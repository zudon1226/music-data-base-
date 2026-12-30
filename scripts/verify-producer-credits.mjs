import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const records = [];
function record(name, ok) {
    records.push({ name, ok });
    if (!ok) {
        console.error(`FAIL: ${name}`);
    }
}

const page = read("app/page.tsx");
const field = read("components/upload/producer-credits-field.tsx");

record("lib/producer-credits.ts exists", fs.existsSync(path.join(root, "lib/producer-credits.ts")));
record("ProducerCreditsField component", field.includes("ProducerCreditsField"));
record("registered producer picker", field.includes("addRegistered") && field.includes("Search MDB producers"));
record("external producer entry", field.includes("addExternal") && field.includes("producerProfileId: null"));
record("remove producer credit", field.includes("removeAt") && field.includes("mdb-producer-credits-remove"));
record("optional empty state", field.includes("No producer assigned"));

const uploadApis = [
    ["upload-audio", "app/api/upload-audio/route.ts"],
    ["video-upload", "app/api/video-upload/route.ts"],
    ["albums/create", "app/api/albums/create/route.ts"],
    ["albums PATCH", "app/api/albums/route.ts"],
    ["songs PATCH", "app/api/songs/[id]/route.ts"],
    ["videos PATCH", "app/api/videos/[id]/route.ts"],
    ["producers beats", "app/api/producers/route.ts"],
];
for (const [label, rel] of uploadApis) {
    const src = read(rel);
    record(`${label} parses producerCredits`, src.includes("readProducerCreditsBody"));
    const columnFallback = src.includes("stripProducerCreditsColumn")
        || src.includes("isProducerCreditsInsertError")
        || (label === "video-upload" && src.includes('"producer_credits"') && src.includes("OPTIONAL_VIDEO_INSERT_COLUMNS"));
    record(`${label} column fallback`, columnFallback);
}

record("song upload form credits", page.includes('t("upload.uploadSong")') && page.includes("!isBeatLikeUploadMode(uploadMode)"));
record("beat upload credits", page.includes('uploadMode === "beat"') && page.includes("Producer credits (optional collaborators)"));
record("instrumental upload credits", page.includes('uploadMode === "instrumental"'));
record("album upload credits", page.includes("Album producer credits"));
record("album track credits", page.includes("album-track-credits") && page.includes("albumTrackProducerCredits"));
record("video upload credits", page.includes("videoForm.producerCredits"));
record("song edit credits PATCH", page.includes("saveEditedSong") && page.includes("producerCredits: credits"));
record("video edit credits PATCH", page.includes("saveEditedVideo") && page.includes("editVideoForm.producerCredits"));
record("album edit credits PATCH", page.includes("saveEditedAlbum") && page.includes("producerCredits: editAlbumForm.producerCredits"));
record("catalog parse row", page.includes("parseProducerCreditsFromRow"));
record("catalog display label", page.includes("formatProducerCreditsLabel"));
record("genre cleanup helpers wired", page.includes("uploadSongGenreOptions") && page.includes("uploadBeatGenreOptions"));
record("migration draft present", fs.existsSync(path.join(root, "supabase/migrations/202612301830_content_producer_credits.sql")));
record("upload agreement gold CTA styles", page.includes("upload-agreement-gate .creator-upload-legal-actions button"));
record("creator studio entry wired", page.includes('data-creator-studio-entry="header"') && read("lib/creator-studio-entry.ts").includes("shouldShowCreatorStudioEntry"));
record("desktop video runner passes credits", read("lib/desktop-video-upload-runner.ts").includes("producerCredits"));
record("multi-credit column fallback blocked", read("lib/producer-credits.ts").includes("producerCreditsColumnFallbackBlocked")
    && read("app/api/upload-audio/route.ts").includes("producerCreditsColumnFallbackBlocked"));

for (const script of ["lib/producer-credits.test.mjs", "lib/producer-credits-security.test.mjs", "lib/producer-credits-migration.test.mjs"]) {
    const result = spawnSync("node", [script], { cwd: root, encoding: "utf8" });
    record(script, result.status === 0);
    if (result.status !== 0) {
        console.error(result.stdout || result.stderr);
    }
}

const failed = records.filter((entry) => !entry.ok);
if (failed.length > 0) {
    console.error(`verify-producer-credits.mjs: ${failed.length} failed / ${records.length}`);
    process.exit(1);
}
console.log(`verify-producer-credits.mjs: PASS (${records.length} checks)`);