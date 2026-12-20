/**
 * Read-only git ancestry check for a Vercel Production deploy commit SHA.
 * Does not call Vercel or Production HTTP — operator supplies exact SHA from dashboard.
 *
 * Environment:
 *   VERIFY_PRODUCTION_DEPLOY_SHA — required full or short git commit (40+ hex prefix)
 */
import { execFileSync } from "node:child_process";

export const PRIVATE_MEDIA_REMEDIATION_SHA = "af5309e";
export const OWNER_VERIFIER_SHA = "0f788aa";
export const MAIN_PRIVATE_MEDIA_MERGE_SHA = "e541e7e";

/** Printed when operator has not set VERIFY_PRODUCTION_DEPLOY_SHA (P0-4). */
export const P0_4_OWNER_SHA_INSTRUCTIONS = [
    "P0-4 — How to obtain the Production Git commit SHA (do not use origin/main or deployment aliases):",
    "1. Open https://vercel.com and select the Music Data Base project.",
    "2. Open Deployments; confirm the Environment filter is Production (not Preview).",
    "3. Open the deployment currently serving https://www.digitalmusicdatabase.com (Production, Ready).",
    "4. In deployment Details, find Source / Git — copy the full Commit SHA (40-character hex).",
    "5. Run: VERIFY_PRODUCTION_DEPLOY_SHA=<that-sha> node scripts/verify-production-deploy-sha-ancestry.mjs",
    "6. P0-4 PASS only when this script exits 0. Do not paste API tokens or .env secrets into git.",
].join("\n");

const REQUIRED_PATHS = [
    "lib/song-private-bucket-policy.ts",
    "lib/verify-production-owner-readonly.mjs",
];

function git(repoRoot, args) {
    return execFileSync("git", args, { cwd: repoRoot, encoding: "utf8" }).trim();
}

function objectExists(repoRoot, ref) {
    try {
        git(repoRoot, ["cat-file", "-e", `${ref}^{commit}`]);
        return true;
    } catch {
        return false;
    }
}

function isAncestor(repoRoot, ancestor, descendant) {
    try {
        git(repoRoot, ["merge-base", "--is-ancestor", ancestor, descendant]);
        return true;
    } catch {
        return false;
    }
}

function resolveFullSha(repoRoot, ref) {
    return git(repoRoot, ["rev-parse", ref]);
}

function pathExistsAt(repoRoot, commit, relPath) {
    try {
        git(repoRoot, ["cat-file", "-e", `${commit}:${relPath}`]);
        return true;
    } catch {
        return false;
    }
}

/**
 * @param {{ repoRoot: string, deployShaInput: string }} params
 */
export function verifyProductionDeployShaAncestry({ repoRoot, deployShaInput }) {
    const deployInput = String(deployShaInput || "").trim();
    const rows = [];

    function record(name, ok, detail = "") {
        rows.push({ name, ok: Boolean(ok), detail: String(detail || "") });
    }

    if (!deployInput) {
        record("VERIFY_PRODUCTION_DEPLOY_SHA set", false, "missing");
        return { rows, deploySha: "", parityPass: false, exitCode: 2 };
    }

    if (!/^[0-9a-f]{7,40}$/i.test(deployInput)) {
        record("deploy SHA format", false, deployInput);
        return { rows, deploySha: "", parityPass: false, exitCode: 2 };
    }

    if (!objectExists(repoRoot, deployInput)) {
        record("deploy SHA exists in local git", false, deployInput);
        return { rows, deploySha: "", parityPass: false, exitCode: 1 };
    }

    const deploySha = resolveFullSha(repoRoot, deployInput);
    record("deploy SHA resolved", true, deploySha);

    const checks = [
        {
            name: `ancestor ${PRIVATE_MEDIA_REMEDIATION_SHA} (private-media remediation)`,
            ref: PRIVATE_MEDIA_REMEDIATION_SHA,
        },
        {
            name: `ancestor ${OWNER_VERIFIER_SHA} (GET-only owner verifier)`,
            ref: OWNER_VERIFIER_SHA,
        },
        {
            name: `ancestor ${MAIN_PRIVATE_MEDIA_MERGE_SHA} (main merge PR #27)`,
            ref: MAIN_PRIVATE_MEDIA_MERGE_SHA,
        },
    ];

    let allAncestors = true;
    for (const check of checks) {
        if (!objectExists(repoRoot, check.ref)) {
            record(check.name, false, "marker commit not in local repo");
            allAncestors = false;
            continue;
        }
        const ok = isAncestor(repoRoot, check.ref, deploySha);
        record(check.name, ok, ok ? "contained" : "NOT contained");
        if (!ok) allAncestors = false;
    }

    let pathsOk = true;
    for (const relPath of REQUIRED_PATHS) {
        const ok = pathExistsAt(repoRoot, deploySha, relPath);
        record(`path at deploy: ${relPath}`, ok, ok ? "present" : "missing");
        if (!ok) pathsOk = false;
    }

    const parityPass = allAncestors && pathsOk;
    record("P0-4 deploy parity (git ancestry + paths)", parityPass, parityPass ? "PASS" : "FAIL");

    return {
        rows,
        deploySha,
        parityPass,
        exitCode: parityPass ? 0 : 1,
    };
}

export function runProductionDeployShaAncestryVerifier(env, repoRoot) {
    const deployInput = env.VERIFY_PRODUCTION_DEPLOY_SHA || env.MDB_VERCEL_PRODUCTION_DEPLOY_SHA || "";
    const outcome = verifyProductionDeployShaAncestry({
        repoRoot,
        deployShaInput: deployInput,
    });
    for (const row of outcome.rows) {
        console.log(`${row.ok ? "PASS" : "FAIL"} ${row.name}${row.detail ? ` — ${row.detail}` : ""}`);
    }
    console.log(`\nPRODUCTION_DEPLOY_SHA=${outcome.deploySha || "(unset)"}`);
    console.log(`PRODUCTION_DEPLOY_PARITY=${outcome.parityPass ? "PASS" : "NOT_VERIFIED_OR_FAIL"}`);
    if (!String(deployInput).trim() || outcome.exitCode === 2) {
        console.log(`\n${P0_4_OWNER_SHA_INSTRUCTIONS}`);
    }
    return outcome;
}