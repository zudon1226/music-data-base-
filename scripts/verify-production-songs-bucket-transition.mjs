#!/usr/bin/env node
/**
 * Production songs private-bucket transition verifier (10S.14).
 * Env (process.env only):
 *   NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY
 *   VERIFY_BASE_URL (default https://www.digitalmusicdatabase.com)
 *   EXPECT_SONGS_BUCKET_PRIVATE=true — after songs.public=false
 *   PRODUCTION_RESOLVE_PATH_VIA_REST=true — resolve path via service role (not logged)
 *   VERIFY_OWNER_ACCESS_TOKEN — optional owner folder + sales GET probes
 */
import { runProductionSongsBucketTransitionVerifier } from "../lib/verify-production-songs-bucket-transition.mjs";

const outcome = await runProductionSongsBucketTransitionVerifier(process.env);
console.log(
  `\nPRODUCTION_SONGS_BUCKET_TRANSITION_FAILS=${outcome.rows.filter((r) => r.result === "FAIL").length}`,
);
console.log(
  `PRODUCTION_SONGS_BUCKET_TRANSITION_NOT_VERIFIED=${outcome.rows.filter((r) => r.result === "NOT_VERIFIED").length}`,
);
process.exit(outcome.exitCode);