# Mixtape Phase 3 — disposable database

## Runtime inspected

| Tool | Result |
|------|--------|
| Docker CLI | Installed (`Docker version 29.10.1`) |
| Podman | Not installed |
| `psql` host client | Not required when using `docker exec` |
| Supabase CLI | Not used (isolated Postgres only) |

## Blocker (2025-12-30, confirmed Phase 4)

`node scripts/run-mixtape-disposable-db.mjs` fails with:

```text
permission denied while trying to connect to the docker API at unix:///var/run/docker.sock
```

Host details: `/var/run/docker.sock` is `root:docker` mode `660`; current user is **not** in the `docker` group. **Do not** chmod the socket or weaken host policy without owner authorization.

### Safe alternatives (operator)

1. **Authorized Docker access** — add the operator user to the `docker` group (host change; owner approval only), then run the script below.
2. **Podman rootless** — `podman run …` with the same `postgres:16-alpine` image and `docker exec` replaced by `podman exec` (not installed in this environment).
3. **Local PostgreSQL** — install `postgresql` client/server on an isolated port, create `mdb_mixtape_disposable`, `psql -f` bootstrap + migrations in order (no Supabase Storage integration).

The script and SQL bootstrap are in-repo; an operator with Docker access should run:

```bash
node scripts/run-mixtape-disposable-db.mjs
```

Expected fingerprint: `md5(current_database() || 'mdb-mixtape-disposable-v1')` printed by the script.

## What the runner applies

1. `scripts/mixtape-disposable-db/bootstrap-minimal.sql` — stub `auth.users`, `profiles`, `user_roles`, `founding_members`, `songs`, admin/upload helper functions.
2. `supabase/migrations/202611181000_mixtape_phase1_foundation.sql`
3. `supabase/migrations/202612302200_mixtape_phase2_dj_copyright.sql`
4. `supabase/migrations/202612304000_mixtape_phase4_dmca_enforcement.sql`

Smoke assertion: uncleared `dj_continuous` mixtape with `copyright_review_status = pending` must not pass `mixtape_is_publicly_listable`.

## Authorization

Do **not** point this script at Staging (`jzlegcbotqfzevtczwhx`) or Production. Local disposable container only.