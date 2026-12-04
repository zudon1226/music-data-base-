import { register } from "node:module";
import { pathToFileURL } from "node:url";

register(new URL("./ts-test-import-loader.mjs", import.meta.url), pathToFileURL("./"));