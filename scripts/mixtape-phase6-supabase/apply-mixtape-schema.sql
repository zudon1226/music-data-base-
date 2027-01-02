-- Phase 6 isolated Supabase schema (mixtape-qualified baseline; not Production/Staging).
\ir ../../../scripts/mixtape-disposable-db/bootstrap-minimal.sql
\ir ../../../supabase/migrations/202611181000_mixtape_phase1_foundation.sql
\ir ../../../supabase/migrations/202612302200_mixtape_phase2_dj_copyright.sql
\ir ../../../supabase/migrations/202612304000_mixtape_phase4_dmca_enforcement.sql
\ir ../../../scripts/mixtape-disposable-db/post-migrate-api-grants.sql
\ir ../supabase/seed.sql
\ir ./storage-mixtapes-boundary.sql