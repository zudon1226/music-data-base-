# DRAFT — Content-specific rights declarations (framework)

**Status:** For legal counsel review only. **Not** active in Production signup or upload flows.

## Purpose

Separate the general **Creator / Upload Agreement** (account-wide) from **content-specific attestations** collected at publish time per content type.

## Declaration types (proposed)

| Content type | Declaration | When collected |
|--------------|-------------|----------------|
| Songs, albums, beats | Existing creator upload agreement + ownership fields | Upload / publish |
| Artist Mixtape (multitrack) | Artist Mixtape Rights Declaration | Mixtape publish |
| DJ / Sound System Mixtape | DJ Performance Upload Declaration | DJ mix publish (after fingerprint review) |

## Non-representation for DJs

The DJ Performance Upload Declaration must **not** require the uploader to claim master recording ownership over third-party tracks embedded in a continuous performance. DJs attest to **performance rights in their mix presentation**, accurate **featured artist** attribution, and cooperation with copyright review — not blanket ownership of all embedded recordings.

## Versioning

Each declaration has `declaration_version`, `accepted_at`, `user_id`, `content_id`, and `content_type` stored immutably for audit.