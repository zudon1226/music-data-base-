#!/usr/bin/env node
/**
 * Production video read-only verifier (10S.10).
 * Environment (process.env only):
 *   VERIFY_BASE_URL — e.g. https://www.digitalmusicdatabase.com
 *   PRODUCTION_CLEAR_VIDEO_ID — optional clear catalog id for B5
 *   NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ANON_KEY — optional B1 object deny probe
 */
import { runProductionVideoReadonlyVerifier } from "../lib/verify-production-video-readonly.mjs";

const outcome = await runProductionVideoReadonlyVerifier(process.env);
console.log(
  `\nPRODUCTION_VIDEO_READONLY_FAILS=${outcome.rows.filter((r) => r.result === "FAIL").length}`,
);
console.log(
  `PRODUCTION_VIDEO_READONLY_NOT_VERIFIED=${outcome.rows.filter((r) => r.result === "NOT_VERIFIED").length}`,
);
process.exit(outcome.exitCode);