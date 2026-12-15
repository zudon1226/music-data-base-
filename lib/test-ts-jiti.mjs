import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const libDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(libDir, "..");

export function createTsJiti() {
    return require("jiti")(libDir, {
        alias: {
            "@/lib": libDir,
            "@/components": join(projectRoot, "components"),
        },
    });
}