#!/usr/bin/env node
/**
 * Local JWT structure check for VERIFY_OWNER_ACCESS_TOKEN (no token printed).
 * Does not call Production APIs.
 */
import {
  assessAccessTokenJwtMetadata,
  assessOwnerVerifierPreflight,
} from "../lib/verify-production-owner-readonly.mjs";

const preflight = assessOwnerVerifierPreflight(process.env);
const metadata = assessAccessTokenJwtMetadata(process.env.VERIFY_OWNER_ACCESS_TOKEN || "");
const handoffMetadataOk =
  preflight.tokenPresent &&
  metadata.jwtStructureOk &&
  metadata.signatureDecodable &&
  metadata.expired === false;

console.log(
  JSON.stringify(
    {
      verifyBaseUrlPresent: Boolean(preflight.baseUrl),
      tokenPresent: preflight.tokenPresent,
      /** Compare to Firefox §8.4 `browserTokenLength` — must match exactly. */
      tokenLength: preflight.tokenLength,
      jwtStructureOk: metadata.jwtStructureOk,
      segmentCount: metadata.segmentCount,
      startsWithEyJ: metadata.startsWithEyJ,
      payloadDecodable: metadata.payloadDecodable,
      signatureDecodable: metadata.signatureDecodable,
      expIso: metadata.expIso,
      expired: metadata.expired,
      handoffMetadataOk,
      structureReason: metadata.structureReason,
      preflightOk: preflight.ok,
      missing: preflight.missing,
      tokenErrors: preflight.tokenErrors,
    },
    null,
    2,
  ),
);

process.exit(preflight.ok && handoffMetadataOk ? 0 : 1);