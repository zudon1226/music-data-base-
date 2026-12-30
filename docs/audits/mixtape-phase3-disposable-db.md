# Mixtape Phase 3 — disposable database

## Runtime inspected

| Tool | Result |
|------|--------|
| Docker CLI | Installed (`Docker version 29.10.1`) |
| Podman | Not installed |
| `psql` host client | Not required when using `docker exec` |
| Supabase CLI | Not used (isolated Postgres only) |

## Blocker (2025-12-30)

`node scripts/run-mixtape-disposable-db.mjs` fails with:

```text
permission denied while trying to connect to the docker API at unix:///var/run/docker.sock
```

The agent environment cannot access the Docker socket without elevated group membership. The script and SQL bootstrap are in-repo; an operator with Docker access should run:

```bash
node scripts/run-mixtape-disposable-db.mjs
```

Expected fingerprint: `md5(current_database() || 'mdb-mixtape-disposable-v1')` printed by the script.

## What the runner applies

1. `scripts/mixtape-disposable-db/bootstrap-minimal.sql` — stub `auth.users`, `profiles`, `user_roles`, `founding_members`, `songs`, admin/upload helper functions.
2. `supabase/migrations/202611181000_mixtape_phase1_foundation.sql`
3. `supabase/migrations/202612302200_mixtape_phase2_dj_copyright.sql`

Smoke assertion: uncleared `dj_continuous` mixtape with `copyright_review_status = pending` must not pass `mixtape_is_publicly_listable`.

## Authorization

Do **not** point this script at Staging (`jzlegcbotqfzevtczwhx`) or Production. Local disposable container only.