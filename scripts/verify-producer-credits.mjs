import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const records = [];
function record(name, ok) {
    records.push({ name, ok });
    if (!ok) {
        console.error(`FAIL: ${name}`);
    }
}

record("lib/producer-credits.ts exists", fs.existsSync(path.join(root, "lib/producer-credits.ts")));
record("ProducerCreditsField component", read("components/upload/producer-credits-field.tsx").includes("ProducerCreditsField"));
record("upload-audio parses producerCredits", read("app/api/upload-audio/route.ts").includes("readProducerCreditsBody"));
record("video-upload parses producerCredits", read("app/api/video-upload/route.ts").includes("readProducerCreditsBody"));
record("page uses ProducerCreditsField", read("app/page.tsx").includes("ProducerCreditsField"));
record("genre cleanup helpers wired", read("app/page.tsx").includes("uploadSongGenreOptions"));
record("migration draft present", fs.existsSync(path.join(root, "supabase/migrations/202612301830_content_producer_credits.sql")));
record("upload agreement gold CTA styles", read("app/page.tsx").includes("upload-agreement-gate .creator-upload-legal-actions button"));
record("creator studio entry wired", read("app/page.tsx").includes("data-creator-studio-entry=\"header\"") && read("lib/creator-studio-entry.ts").includes("shouldShowCreatorStudioEntry"));

const failed = records.filter((entry) => !entry.ok);
if (failed.length > 0) {
    process.exit(1);
}
console.log(`verify-producer-credits.mjs: PASS (${records.length} checks)`);