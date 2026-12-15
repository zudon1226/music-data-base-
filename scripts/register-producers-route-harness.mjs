import { register } from "node:module";
import { pathToFileURL } from "node:url";

register(new URL("./producers-route-harness-loader.mjs", import.meta.url), pathToFileURL("./"));