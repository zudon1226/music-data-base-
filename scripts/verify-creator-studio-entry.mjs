import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const records = [];
function record(name, ok) {
    records.push({ name, ok });
    if (!ok) console.error(`FAIL: ${name}`);
}

record("creator studio entry lib", read("lib/creator-studio-entry.ts").includes("shouldShowCreatorStudioEntry"));
record("sidebar entry button", read("components/desktop-app-sidebar-nav.tsx").includes('data-creator-studio-entry="sidebar"'));
record("mobile entry button", read("components/mobile-app-horizontal-nav.tsx").includes('data-creator-studio-entry="mobile"'));
record("header entry button", read("app/page.tsx").includes('data-creator-studio-entry="header"'));
record("openCreatorStudioEntry handler", read("app/page.tsx").includes("function openCreatorStudioEntry"));
record("nav.creatorStudio i18n", read("lib/i18n/messages/en.ts").includes('creatorStudio: "Creator Studio"'));

if (records.some((row) => !row.ok)) process.exit(1);
console.log(`verify-creator-studio-entry.mjs: PASS (${records.length} checks)`);