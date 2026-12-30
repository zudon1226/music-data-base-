# Producer credits migration — data-preserving rollback (Staging/Production)

**Migration:** `202612301830_content_producer_credits.sql`  
**Columns:** `producer_credits jsonb NOT NULL DEFAULT '[]'` on `songs`, `videos`, `albums`, `producer_beats`.

## Before rollback

1. **Export** `producer_credits` for all four tables (service-role or `pg_dump` column slice).
2. **Mirror first credit to legacy** if legacy columns were edited after migration:
   - `producer` / `producer_name` ← first entry `displayName`
   - `producer_id` / `producer_profile_id` ← first entry `producerProfileId` (UUID only)
3. Rows with **multiple credits** cannot be fully represented in legacy single columns; preserve JSON export as source of truth until re-migration.

## Rollback steps (authorized DBA only)

1. Stop app writes or accept brief maintenance window.
2. Run legacy sync SQL (example pattern per table):

```sql
-- songs: optional legacy sync from jsonb before drop
update public.songs s set
  producer = coalesce(nullif(trim((s.producer_credits->0->>'displayName')), ''), producer),
  producer_id = coalesce(nullif((s.producer_credits->0->>'producerProfileId'), '')::uuid, producer_id)
where jsonb_array_length(s.producer_credits) > 0;
```

Repeat for `videos` (`producer_name`, `producer_profile_id`), `albums`, `producer_beats` with matching legacy column names.

3. `alter table ... drop column if exists producer_credits` on each table (only after export + legacy sync).
4. Remove migration row from `supabase_migrations.schema_migrations` for version `202612301830` if using Supabase migration tracking.
5. Deploy app SHA that supports legacy-only mode (pre-migration behavior; multi-credit saves return 503).

## Re-apply

Re-run the migration file; backfill is idempotent for empty `producer_credits` arrays with legacy producer data.