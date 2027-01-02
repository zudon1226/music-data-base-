
> music-data-base@0.1.0 verify:mixtape:disposable-db
> node scripts/run-mixtape-disposable-db.mjs && node scripts/verify-mixtape-phase5-runtime.mjs

Isolation OK: container=mdb-mixtape-disposable-pg db=mdb_mixtape_disposable port=55432 (not Staging/Production Supabase)
Disposable DB identity: 41ce8d5971cbed4212c2e33ab2bf2f96 (mdb_mixtape_disposable @ localhost:55432, fingerprint=mdb-mixtape-disposable-v1)
run-mixtape-disposable-db.mjs PASS
{
  "container": "mdb-mixtape-disposable-pg",
  "database": "mdb_mixtape_disposable",
  "identity": "41ce8d5971cbed4212c2e33ab2bf2f96",
  "passed": 35,
  "failed": 0,
  "records": [
    {
      "name": "disposable db identity fingerprint",
      "ok": true,
      "detail": "41ce8d5971cbed4212c2e33ab2bf2f96"
    },
    {
      "name": "database name isolated",
      "ok": true,
      "detail": ""
    },
    {
      "name": "mixtapes table present",
      "ok": true,
      "detail": ""
    },
    {
      "name": "mixtapes publish trigger installed",
      "ok": true,
      "detail": "count=2"
    },
    {
      "name": "rpc mixtape_is_publicly_listable",
      "ok": true,
      "detail": ""
    },
    {
      "name": "rpc begin_mixtape_playback_session",
      "ok": true,
      "detail": ""
    },
    {
      "name": "rpc enforce_mixtape_publish_rules",
      "ok": true,
      "detail": ""
    },
    {
      "name": "rpc can_create_mixtapes",
      "ok": true,
      "detail": ""
    },
    {
      "name": "RLS enabled mixtapes",
      "ok": true,
      "detail": ""
    },
    {
      "name": "RLS enabled mixtape_tracks",
      "ok": true,
      "detail": ""
    },
    {
      "name": "RLS enabled copyright_claims",
      "ok": true,
      "detail": ""
    },
    {
      "name": "RLS enabled copyright_notifications",
      "ok": true,
      "detail": ""
    },
    {
      "name": "RLS enabled dmca_notices",
      "ok": true,
      "detail": ""
    },
    {
      "name": "RLS enabled repeat_infringer_violations",
      "ok": true,
      "detail": ""
    },
    {
      "name": "seed artist/dj fixtures",
      "ok": true,
      "detail": ""
    },
    {
      "name": "artist playback session issued (service_role RPC)",
      "ok": true,
      "detail": "6d9d9768-9534-4b5d-b0cb-8a74e8247d41"
    },
    {
      "name": "playback session advance",
      "ok": true,
      "detail": ""
    },
    {
      "name": "cross-user playback advance denied",
      "ok": true,
      "detail": ""
    },
    {
      "name": "uncleared DJ mix not publicly listable",
      "ok": true,
      "detail": ""
    },
    {
      "name": "DJ publish without clearance blocked by trigger",
      "ok": true,
      "detail": ""
    },
    {
      "name": "revoked licensing not listable",
      "ok": true,
      "detail": ""
    },
    {
      "name": "copyright claim insert",
      "ok": true,
      "detail": ""
    },
    {
      "name": "copyright claim present",
      "ok": true,
      "detail": ""
    },
    {
      "name": "copyright dispute insert",
      "ok": true,
      "detail": ""
    },
    {
      "name": "DMCA notice insert",
      "ok": true,
      "detail": ""
    },
    {
      "name": "DMCA notice present",
      "ok": true,
      "detail": ""
    },
    {
      "name": "DMCA takedown timestamp + audit event",
      "ok": true,
      "detail": ""
    },
    {
      "name": "DMCA restoration eligibility fields",
      "ok": true,
      "detail": ""
    },
    {
      "name": "repeat-infringer violation + action",
      "ok": true,
      "detail": ""
    },
    {
      "name": "RLS copyright notification recipient read",
      "ok": true,
      "detail": ""
    },
    {
      "name": "cross-user copyright notification hidden",
      "ok": true,
      "detail": ""
    },
    {
      "name": "storage path ownership valid",
      "ok": true,
      "detail": ""
    },
    {
      "name": "storage path cross-user rejected",
      "ok": true,
      "detail": ""
    },
    {
      "name": "DJ continuous storage path ownership",
      "ok": true,
      "detail": ""
    },
    {
      "name": "signed playback URL TTL bounded (1 hour)",
      "ok": true,
      "detail": ""
    }
  ]
}
verify-mixtape-phase5-runtime.mjs PASS (35 runtime checks)
