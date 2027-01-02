#!/usr/bin/env node
/**
 * Phase 5 runtime qualification against disposable Docker Postgres only.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
    assertDisposableIsolation,
    CONTAINER,
    DB,
    dockerPsql,
    dockerSh,
    disposableDbIdentity,
    RLS_PROBE_USER,
} from "./mixtape-disposable-pg-lib.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function validateOwnedTrackPath(storagePath, userId, mixtapeId) {
    const parts = storagePath.trim().replace(/^\/+/, "").split("/");
    return parts[0] === userId && parts[1] === mixtapeId && parts[2] === "tracks" && parts.length >= 4;
}

function validateOwnedContinuousPath(storagePath, userId, mixtapeId) {
    const parts = storagePath.trim().replace(/^\/+/, "").split("/");
    return parts[0] === userId && parts[1] === mixtapeId && parts[2] === "continuous" && parts.length >= 4;
}

const records = [];
function record(name, ok, detail = "") {
    records.push({ name, ok, detail });
    if (!ok) console.error(`FAIL: ${name}${detail ? ` — ${detail}` : ""}`);
}

function sqlScalar(sql, options = {}) {
    const out = dockerPsql(sql, { tuplesOnly: true, ...options });
    if (!out.ok) throw new Error(out.stderr || out.stdout);
    return out.stdout.split("\n").filter(Boolean).pop()?.trim() || "";
}

function sqlOk(sql) {
    return dockerPsql(sql).ok;
}

function main() {
    assertDisposableIsolation();
    const running = dockerSh(["inspect", "-f", "{{.State.Running}}", CONTAINER]);
    if (running !== "true") {
        throw new Error(`Container ${CONTAINER} is not running. Run npm run verify:mixtape:disposable-db first.`);
    }
    const identity = disposableDbIdentity();
    record("disposable db identity fingerprint", identity.length === 32, identity);
    record("database name isolated", sqlScalar("SELECT current_database();") === DB);

    const mixtapesReg = sqlScalar("SELECT to_regclass('public.mixtapes') IS NOT NULL");
    record("mixtapes table present", mixtapesReg === "t");

    const triggerCount = Number(sqlScalar(`
      SELECT count(*) FROM pg_trigger t
      JOIN pg_class c ON c.oid = t.tgrelid
      WHERE c.relname = 'mixtapes' AND NOT t.tgisinternal;
    `));
    record("mixtapes publish trigger installed", triggerCount >= 1, `count=${triggerCount}`);

    for (const fn of [
        "mixtape_is_publicly_listable(public.mixtapes)",
        "begin_mixtape_playback_session(uuid,uuid)",
        "enforce_mixtape_publish_rules()",
        "can_create_mixtapes(uuid)",
    ]) {
        const reg = sqlScalar(`SELECT to_regprocedure('public.${fn}') IS NOT NULL`);
        record(`rpc ${fn.split("(")[0]}`, reg === "t");
    }

    const rlsTables = [
        "mixtapes", "mixtape_tracks", "copyright_claims", "copyright_notifications",
        "dmca_notices", "repeat_infringer_violations",
    ];
    for (const table of rlsTables) {
        const enabled = sqlScalar(`
          SELECT c.relrowsecurity FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public' AND c.relname = '${table}';
        `);
        record(`RLS enabled ${table}`, enabled === "t");
    }

    const seed = `
      INSERT INTO auth.users (id) VALUES
        ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
        ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'),
        ('cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
        ('11111111-1111-4111-8111-111111111111')
      ON CONFLICT DO NOTHING;
      INSERT INTO public.profiles (id, user_id, account_type, is_admin) VALUES
        ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','artist',false),
        ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','listener',false),
        ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','cccccccc-cccc-4ccc-8ccc-cccccccccccc','admin',true),
        ('11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','dj',false)
      ON CONFLICT DO NOTHING;

      INSERT INTO public.mixtapes (id, user_id, title, status, mixtape_kind, copyright_review_status, upload_rights_basis, moderation_state, allow_public_streaming)
      VALUES ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Artist Runtime','published','artist_multitrack','not_required','creator_attestation','clear',true)
      ON CONFLICT (id) DO UPDATE SET status='published', moderation_state='clear';

      INSERT INTO public.mixtape_tracks (id, mixtape_id, user_id, title, position, status, moderation_state, duration_seconds, storage_path, mime_type, file_size)
      VALUES ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','dddddddd-dddd-4ddd-8ddd-dddddddddddd','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Track 1',1,'published','clear',45,
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/dddddddd-dddd-4ddd-8ddd-dddddddddddd/tracks/runtime-track.mp3','audio/mpeg',1024)
      ON CONFLICT (id) DO UPDATE SET status='published', moderation_state='clear', duration_seconds=45;

      INSERT INTO public.mixtapes (id, user_id, title, status, mixtape_kind, copyright_review_status, upload_rights_basis, moderation_state, continuous_storage_path, continuous_mime_type)
      VALUES ('55555555-5555-4555-8555-555555555555','11111111-1111-4111-8111-111111111111','DJ Private','draft','dj_continuous','pending','pending_review','clear',
        '11111111-1111-4111-8111-111111111111/55555555-5555-4555-8555-555555555555/continuous/runtime.mp3','audio/mpeg')
      ON CONFLICT (id) DO NOTHING;
    `;
    record("seed artist/dj fixtures", sqlOk(seed));

    const sessionId = sqlScalar(`
      SELECT public.begin_mixtape_playback_session(
        'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'::uuid,
        'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid
      )::text;
    `);
    record("artist playback session issued (service_role RPC)", sessionId.length === 36, sessionId);

    const advanced = sqlScalar(`
      SELECT public.advance_mixtape_playback_session('${sessionId}'::uuid, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid);
    `);
    record("playback session advance", advanced === "t");

    const wrongUserAdvance = sqlScalar(`
      SELECT public.advance_mixtape_playback_session('${sessionId}'::uuid, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid);
    `);
    record("cross-user playback advance denied", wrongUserAdvance === "f");

    const djListablePrivate = sqlScalar(`
      SELECT public.mixtape_is_publicly_listable(m) FROM public.mixtapes m WHERE id='55555555-5555-4555-8555-555555555555';
    `);
    record("uncleared DJ mix not publicly listable", djListablePrivate === "f");

    const publishBlocked = dockerPsql(`
      UPDATE public.mixtapes
      SET status='published', copyright_review_status='pending', allow_public_streaming=true, rights_basis_code='label_auth'
      WHERE id='55555555-5555-4555-8555-555555555555';
    `);
    record("DJ publish without clearance blocked by trigger", !publishBlocked.ok);

    const revokedListable = sqlScalar(`
      INSERT INTO public.mixtapes (id, user_id, title, status, mixtape_kind, copyright_review_status, upload_rights_basis, moderation_state, allow_public_streaming, rights_basis_code)
      VALUES ('66666666-6666-4666-8666-666666666666','11111111-1111-4111-8111-111111111111','DJ Revoked','published','dj_continuous','cleared','rights_holder_authorized','clear',true,'revoked')
      ON CONFLICT (id) DO UPDATE SET rights_basis_code='revoked', copyright_review_status='cleared', status='published';
      SELECT public.mixtape_is_publicly_listable(m) FROM public.mixtapes m WHERE id='66666666-6666-4666-8666-666666666666';
    `);
    record("revoked licensing not listable", revokedListable === "f");

    record("copyright claim insert", sqlOk(`
      INSERT INTO public.copyright_claims (id, content_type, content_id, status, claimant_rights_holder_id, claimant_user_id, evidence)
      VALUES ('77777777-7777-4777-8777-777777777777','mixtape','55555555-5555-4555-8555-555555555555','open',null,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','{}'::jsonb)
      ON CONFLICT (id) DO UPDATE SET status = excluded.status;
    `));
    const claimId = sqlScalar(`SELECT id::text FROM public.copyright_claims WHERE id='77777777-7777-4777-8777-777777777777';`);
    record("copyright claim present", claimId.length === 36);

    const disputeOk = sqlOk(`
      INSERT INTO public.copyright_disputes (id, claim_id, submitter_user_id, status, statement)
      VALUES ('88888888-8888-4888-8888-888888888888','77777777-7777-4777-8777-777777777777','11111111-1111-4111-8111-111111111111','open','runtime dispute')
      ON CONFLICT DO NOTHING;
    `);
    record("copyright dispute insert", disputeOk);

    record("DMCA notice insert", sqlOk(`
      INSERT INTO public.dmca_notices (id, content_type, content_id, submitter_name, submitter_email, status, notice_kind, statutory_deadline_at, affected_user_id)
      VALUES ('99999999-9999-4999-8999-999999999999','mixtape','55555555-5555-4555-8555-555555555555','Runtime Agent','runtime@test.invalid','received','formal_dmca',now() + interval '10 days','11111111-1111-4111-8111-111111111111')
      ON CONFLICT (id) DO UPDATE SET status = excluded.status;
    `));
    const dmcaId = sqlScalar(`SELECT id::text FROM public.dmca_notices WHERE id='99999999-9999-4999-8999-999999999999';`);
    record("DMCA notice present", dmcaId.length === 36);

    const takedownOk = sqlOk(`
      UPDATE public.dmca_notices SET status='actioned', takedown_applied_at=now() WHERE id='99999999-9999-4999-8999-999999999999';
      INSERT INTO public.dmca_notice_events (notice_id, event_type, note) VALUES ('99999999-9999-4999-8999-999999999999','takedown_applied','runtime');
    `);
    record("DMCA takedown timestamp + audit event", takedownOk);

    const restorationOk = sqlOk(`
      UPDATE public.dmca_notices SET restoration_at=now() WHERE id='99999999-9999-4999-8999-999999999999';
    `);
    record("DMCA restoration eligibility fields", restorationOk);

    const violationOk = sqlOk(`
      INSERT INTO public.repeat_infringer_violations (id, user_id, source_type, source_id, status)
      VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab','11111111-1111-4111-8111-111111111111','dmca_notice','99999999-9999-4999-8999-999999999999','confirmed')
      ON CONFLICT DO NOTHING;
      INSERT INTO public.repeat_infringer_actions (user_id, action_type, violation_id, note)
      VALUES ('11111111-1111-4111-8111-111111111111','warning','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab','runtime');
    `);
    record("repeat-infringer violation + action", violationOk);

    sqlOk(`
      INSERT INTO public.copyright_notifications (id, recipient_user_id, notification_type, title, body)
      VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaac','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','test','Artist note','body')
      ON CONFLICT (id) DO NOTHING;
      INSERT INTO public.copyright_notifications (id, recipient_user_id, notification_type, title, body)
      VALUES ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbd','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','test','Secret','hidden')
      ON CONFLICT (id) DO NOTHING;
    `);
    const notifCountRecipient = sqlScalar(`
      SET ROLE authenticated;
      SELECT set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', false);
      SELECT count(*)::text FROM public.copyright_notifications WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaac';
    `, { user: RLS_PROBE_USER });
    record("RLS copyright notification recipient read", notifCountRecipient === "1");

    const crossNotif = sqlScalar(`
      SET ROLE authenticated;
      SELECT set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', false);
      SELECT count(*)::text FROM public.copyright_notifications WHERE id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbd';
    `, { user: RLS_PROBE_USER });
    record("cross-user copyright notification hidden", crossNotif === "0");

    const trackPath = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/dddddddd-dddd-4ddd-8ddd-dddddddddddd/tracks/runtime-track.mp3";
    record("storage path ownership valid", validateOwnedTrackPath(trackPath, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "dddddddd-dddd-4ddd-8ddd-dddddddddddd"));
    record("storage path cross-user rejected", !validateOwnedTrackPath(trackPath, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "dddddddd-dddd-4ddd-8ddd-dddddddddddd"));

    const continuousPath = "11111111-1111-4111-8111-111111111111/55555555-5555-4555-8555-555555555555/continuous/runtime.mp3";
    record("DJ continuous storage path ownership", validateOwnedContinuousPath(continuousPath, "11111111-1111-4111-8111-111111111111", "55555555-5555-4555-8555-555555555555"));

    const playbackSource = fs.readFileSync(path.join(root, "app/api/mixtapes/playback/route.ts"), "utf8");
    record("signed playback URL TTL bounded (1 hour)", playbackSource.includes("MIXTAPE_PLAYBACK_URL_TTL_SECONDS = 60 * 60"));

    const fails = records.filter((row) => !row.ok).length;
    console.log(JSON.stringify({ container: CONTAINER, database: DB, identity, passed: records.length - fails, failed: fails, records }, null, 2));
    if (fails) {
        console.error(`verify-mixtape-phase5-runtime.mjs FAIL (${fails}/${records.length})`);
        process.exit(1);
    }
    console.log(`verify-mixtape-phase5-runtime.mjs PASS (${records.length} runtime checks)`);
}

try {
    main();
}
catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
}