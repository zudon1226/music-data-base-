/**
 * Android backup / device-transfer policy tests (10S.54). Offline; temp-dir fixtures only.
 *
 * Run: node lib/android-backup-policy.test.mjs
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";

import {
    APP_MANIFEST_REL,
    BACKUP_DOMAINS,
    DATA_EXTRACTION_RULES_REL,
    FULL_BACKUP_CONTENT_REL,
    RELEASE_AAB_REL,
    assessAndroidBackupPolicy,
    assessDataExtractionRules,
    assessFullBackupContent,
    assessManifestBackupAttributes,
    assessReleaseBundleBackupPolicy,
    AAB_DATA_EXTRACTION_RULES_ENTRY,
    AAB_FULL_BACKUP_CONTENT_ENTRY,
    decodeProtoXml,
    listZipEntries,
    mergedManifestPaths,
    parseXmlElements,
    readZipEntry,
} from "./android-backup-policy.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(repoRoot, rel), "utf8");

const excludes = (domains = BACKUP_DOMAINS, path = ".") => domains.map((d) => `<exclude domain="${d}" path="${path}" />`).join("\n");
const rules = (cloud = excludes(), transfer = excludes(), extra = "") =>
    `<?xml version="1.0" encoding="utf-8"?>\n<data-extraction-rules>\n<cloud-backup>${cloud}</cloud-backup>\n<device-transfer>${transfer}</device-transfer>${extra}\n</data-extraction-rules>`;
const legacy = (body = excludes()) => `<?xml version="1.0" encoding="utf-8"?>\n<full-backup-content>${body}</full-backup-content>`;
const manifest = (attrs) =>
    `<?xml version="1.0" encoding="utf-8" ?>\n<manifest xmlns:android="http://schemas.android.com/apk/res/android">\n<application\n ${attrs}\n android:label="@string/app_name">\n<activity android:name=".MainActivity" android:exported="true" />\n</application>\n</manifest>`;
const GOOD_ATTRS = 'android:allowBackup="false" android:dataExtractionRules="@xml/data_extraction_rules" android:fullBackupContent="@xml/backup_rules"';

function issuesOf(result) {
    return result.issues.join(" | ");
}

// Parser is strict and ignores commented-out markup.
{
    const doc = parseXmlElements('<a x="1"><!-- <b/> --><c y=\'2\'/></a>');
    assert.equal(doc.children[0].children.length, 1);
    assert.equal(doc.children[0].children[0].attrs.y, "2");
    assert.throws(() => parseXmlElements("<a><b></a>"));
    assert.throws(() => parseXmlElements("<a>"));
    assert.throws(() => parseXmlElements("<a><b x=1/></a>"));
}

// Real repository policy.
{
    assert.equal(assessManifestBackupAttributes(read(APP_MANIFEST_REL)).ok, true, issuesOf(assessManifestBackupAttributes(read(APP_MANIFEST_REL))));
    assert.equal(assessDataExtractionRules(read(DATA_EXTRACTION_RULES_REL)).ok, true, issuesOf(assessDataExtractionRules(read(DATA_EXTRACTION_RULES_REL))));
    assert.equal(assessFullBackupContent(read(FULL_BACKUP_CONTENT_REL)).ok, true, issuesOf(assessFullBackupContent(read(FULL_BACKUP_CONTENT_REL))));
    assert.match(read("android/variables.gradle"), /targetSdkVersion = (3[1-9]|[4-9]\d)/, "targetSdk >= 31: data-extraction-rules format applies");
}

// Manifest attribute failures.
assert.equal(assessManifestBackupAttributes(manifest(GOOD_ATTRS)).ok, true);
for (const [label, attrs, expected] of [
    ["allowBackup true", GOOD_ATTRS.replace('allowBackup="false"', 'allowBackup="true"'), /allowBackup is "true"/],
    ["allowBackup unset", GOOD_ATTRS.replace('android:allowBackup="false" ', ""), /defaults to true/],
    ["no dataExtractionRules", GOOD_ATTRS.replace(' android:dataExtractionRules="@xml/data_extraction_rules"', ""), /dataExtractionRules/],
    ["wrong dataExtractionRules", GOOD_ATTRS.replace("@xml/data_extraction_rules", "@xml/other"), /dataExtractionRules/],
    ["no fullBackupContent", GOOD_ATTRS.replace(' android:fullBackupContent="@xml/backup_rules"', ""), /fullBackupContent/],
    ["fullBackupContent true", GOOD_ATTRS.replace("@xml/backup_rules", "true"), /fullBackupContent/],
    ["backupAgent", `${GOOD_ATTRS} android:backupAgent=".Agent"`, /backupAgent/],
    ["fullBackupOnly", `${GOOD_ATTRS} android:fullBackupOnly="true"`, /fullBackupOnly/],
    ["tools:replace", `${GOOD_ATTRS} tools:replace="android:allowBackup"`, /tools:replace/],
    ["tools:remove", `${GOOD_ATTRS} tools:remove="android:dataExtractionRules"`, /tools:remove/],
]) {
    const result = assessManifestBackupAttributes(manifest(attrs));
    assert.equal(result.ok, false, label);
    assert.match(issuesOf(result), expected, label);
}
{
    const commented = manifest(GOOD_ATTRS.replace('allowBackup="false"', 'allowBackup="true"'))
        .replace("<application", '<!-- <application android:allowBackup="false"/> --><application');
    assert.equal(assessManifestBackupAttributes(commented).ok, false, "commented-out markup never counts");
    assert.equal(assessManifestBackupAttributes(manifest(GOOD_ATTRS).replace("</manifest>", "<application/></manifest>")).ok, false, "duplicate <application>");
}

// Data extraction rule failures.
assert.equal(assessDataExtractionRules(rules()).ok, true);
assert.equal(assessDataExtractionRules(rules(excludes(BACKUP_DOMAINS, "./"))).ok, true, "./ is the documented current-directory form");
for (const [label, text, expected] of [
    ["missing device-transfer", rules().replace(/<device-transfer>[\s\S]*<\/device-transfer>/, ""), /<device-transfer>.*found 0/],
    ["missing cloud-backup", rules().replace(/<cloud-backup>[\s\S]*<\/cloud-backup>/, ""), /<cloud-backup>.*found 0/],
    ["empty device-transfer", rules(excludes(), ""), /device-transfer>: domains not excluded/],
    ["root only", rules(excludes(["root"])), /cloud-backup>: domains not excluded.*external/],
    ["external missing", rules(excludes(), excludes(BACKUP_DOMAINS.filter((d) => d !== "external"))), /device-transfer>: domains not excluded at path "\.": external/],
    ["device-protected missing", rules(excludes(BACKUP_DOMAINS.filter((d) => !d.startsWith("device_")))), /device_root, device_file, device_database, device_sharedpref/],
    ["subpath only", rules(excludes(BACKUP_DOMAINS, "app_webview")), /cloud-backup>: domains not excluded/],
    ["include in cloud-backup", rules(`${excludes()}<include domain="sharedpref" path="prefs.xml" />`), /cloud-backup>: contains <include>/],
    ["include in device-transfer", rules(excludes(), `<include domain="root" path="." />${excludes()}`), /device-transfer>: contains <include>/],
    ["duplicate section", rules(excludes(), excludes(), `<device-transfer>${excludes()}</device-transfer>`), /found 2/],
    ["cross-platform include", rules(excludes(), excludes(), '<cross-platform-transfer platform="ios"><include domain="file" path="." /></cross-platform-transfer>'), /cross-platform-transfer>: contains <include>/],
    ["unknown section", rules(excludes(), excludes(), "<cloud-backups/>"), /unexpected <cloud-backups>/],
    ["wrong root", legacy(), /root element must be <data-extraction-rules>/],
    ["commented rules", rules(`<!-- ${excludes()} -->`), /cloud-backup>: domains not excluded/],
    ["malformed", "<data-extraction-rules><cloud-backup>", /Unclosed|Malformed/],
]) {
    const result = assessDataExtractionRules(text);
    assert.equal(result.ok, false, label);
    assert.match(issuesOf(result), expected, `${label}: ${issuesOf(result)}`);
}

// Legacy full-backup-content failures.
assert.equal(assessFullBackupContent(legacy()).ok, true);
for (const [label, text] of [
    ["include", legacy(`${excludes()}<include domain="file" path="." />`)],
    ["missing database", legacy(excludes(BACKUP_DOMAINS.filter((d) => d !== "database")))],
    ["wrong root", rules()],
]) {
    assert.equal(assessFullBackupContent(text).ok, false, label);
}

// Repo-level aggregation, including Gradle merged manifests for debug and release.
{
    const root = mkdtempSync(join(tmpdir(), "mdb-backup-policy-"));
    const put = (rel, text) => {
        mkdirSync(dirname(join(root, rel)), { recursive: true });
        writeFileSync(join(root, rel), text);
    };
    put(APP_MANIFEST_REL, manifest(GOOD_ATTRS));
    put(DATA_EXTRACTION_RULES_REL, rules());
    put(FULL_BACKUP_CONTENT_REL, legacy());

    const noMerged = assessAndroidBackupPolicy(root);
    assert.equal(noMerged.ok, true, "merged manifests optional by default");
    assert.equal(assessAndroidBackupPolicy(root, { requireMerged: true }).ok, false, "--require-merged needs merged outputs");

    for (const variant of ["debug", "release"]) {
        for (const path of mergedManifestPaths(root, variant)) {
            mkdirSync(dirname(path), { recursive: true });
            writeFileSync(path, manifest(GOOD_ATTRS));
        }
    }
    assert.equal(assessAndroidBackupPolicy(root, { requireMerged: true }).ok, true);

    writeFileSync(mergedManifestPaths(root, "release")[1], manifest(GOOD_ATTRS.replace('allowBackup="false"', 'allowBackup="true"')));
    const reenabled = assessAndroidBackupPolicy(root, { requireMerged: true });
    assert.equal(reenabled.ok, false, "merger re-enabling backup in release is caught");
    assert.equal(reenabled.checks.find((c) => c.name === "merged release manifest backup attributes").ok, false);
    assert.equal(reenabled.checks.find((c) => c.name === "merged debug manifest backup attributes").ok, true);

    writeFileSync(mergedManifestPaths(root, "release")[1], manifest(GOOD_ATTRS));
    writeFileSync(mergedManifestPaths(root, "debug")[0], manifest(GOOD_ATTRS.replace(' android:dataExtractionRules="@xml/data_extraction_rules"', "")));
    assert.equal(assessAndroidBackupPolicy(root, { requireMerged: true }).ok, false, "merger dropping extraction rules in debug is caught");

    const empty = mkdtempSync(join(tmpdir(), "mdb-backup-policy-empty-"));
    const missing = assessAndroidBackupPolicy(empty);
    assert.equal(missing.ok, false);
    assert.equal(missing.checks.filter((c) => !c.ok && /missing/.test(c.detail)).length, 3);
}

// Release bundle (AAB) manifest check.
{
    const zip = (entries) => {
        const locals = [];
        const centrals = [];
        let offset = 0;
        for (const [name, content, deflate] of entries) {
            const nameBuf = Buffer.from(name);
            const data = deflate ? deflateRawSync(content) : content;
            const local = Buffer.alloc(30);
            local.writeUInt32LE(0x04034b50, 0);
            local.writeUInt16LE(deflate ? 8 : 0, 8);
            local.writeUInt32LE(data.length, 18);
            local.writeUInt32LE(content.length, 22);
            local.writeUInt16LE(nameBuf.length, 26);
            const central = Buffer.alloc(46);
            central.writeUInt32LE(0x02014b50, 0);
            central.writeUInt16LE(deflate ? 8 : 0, 10);
            central.writeUInt32LE(data.length, 20);
            central.writeUInt32LE(content.length, 24);
            central.writeUInt16LE(nameBuf.length, 28);
            central.writeUInt32LE(offset, 42);
            locals.push(local, nameBuf, data);
            centrals.push(central, nameBuf);
            offset += 30 + nameBuf.length + data.length;
        }
        const cd = Buffer.concat(centrals);
        const eocd = Buffer.alloc(22);
        eocd.writeUInt32LE(0x06054b50, 0);
        eocd.writeUInt16LE(entries.length, 8);
        eocd.writeUInt16LE(entries.length, 10);
        eocd.writeUInt32LE(cd.length, 12);
        eocd.writeUInt32LE(offset, 16);
        return Buffer.concat([...locals, cd, eocd]);
    };
    const varint = (n) => {
        const out = [];
        do {
            let byte = n % 128;
            n = Math.floor(n / 128);
            if (n) byte |= 0x80;
            out.push(byte);
        } while (n);
        return Buffer.from(out);
    };
    const lenField = (num, payload) => Buffer.concat([varint(num * 8 + 2), varint(payload.length), payload]);
    const strField = (num, text) => lenField(num, Buffer.from(text));
    const intField = (num, value) => Buffer.concat([varint(num * 8), varint(value)]);
    const ANDROID = "http://schemas.android.com/apk/res/android";
    const sourcePosition = lenField(4, intField(1, 7));
    /** aapt2 protobuf XML from an element tree, including fields the decoder must skip. */
    const encodeElement = (el) => Buffer.concat([
        strField(3, el.name),
        ...Object.entries(el.attrs).filter(([k]) => !k.startsWith("xmlns")).map(([key, value]) => {
            const [ns, name] = key.startsWith("android:") ? [ANDROID, key.slice(8)] : ["", key];
            return lenField(4, Buffer.concat([ns ? strField(1, ns) : Buffer.alloc(0), strField(2, name), strField(3, value), sourcePosition, intField(5, 0x01010280), lenField(6, Buffer.from([0x3a, 0x02, 0x40, 0x00]))]));
        }),
        ...el.children.map((child) => lenField(5, Buffer.concat([lenField(1, encodeElement(child)), lenField(3, intField(1, 3))]))),
    ]);
    const toProto = (text) => Buffer.concat([lenField(1, encodeElement(parseXmlElements(text).children[0])), lenField(3, intField(1, 1))]);
    const MANIFEST = "base/manifest/AndroidManifest.xml";
    const bundle = ({ manifestText = manifest(GOOD_ATTRS), rulesText = rules(), legacyText = legacy(), extra = [], deflate = true } = {}) => zip([
        ["base/dex/classes.dex", Buffer.from("dex"), deflate],
        ...(manifestText === null ? [] : [[MANIFEST, toProto(manifestText), deflate]]),
        ...(rulesText === null ? [] : [[AAB_DATA_EXTRACTION_RULES_ENTRY, toProto(rulesText), deflate]]),
        ...(legacyText === null ? [] : [[AAB_FULL_BACKUP_CONTENT_ENTRY, toProto(legacyText), deflate]]),
        ...extra,
    ]);
    const withSource = { sourceDataExtractionRules: rules(), sourceFullBackupContent: legacy() };

    // Decoder round-trips the element tree the text parser produces.
    {
        const strip = (el) => ({ name: el.name, attrs: Object.fromEntries(Object.entries(el.attrs).filter(([k]) => !k.startsWith("xmlns"))), children: el.children.map(strip) });
        for (const text of [manifest(GOOD_ATTRS), rules(), legacy()]) {
            assert.deepEqual(decodeProtoXml(toProto(text)).children[0], strip(parseXmlElements(text).children[0]));
        }
        assert.throws(() => decodeProtoXml(Buffer.from([0x0a, 0x05, 0x1a])), /Truncated/);
        assert.throws(() => decodeProtoXml(Buffer.alloc(0)), /Not a protobuf XML document/);
    }

    for (const deflate of [false, true]) {
        const good = bundle({ deflate });
        assert.equal(readZipEntry(good, "base/dex/classes.dex").toString(), "dex");
        const result = assessReleaseBundleBackupPolicy(good, withSource);
        assert.equal(result.ok, true, `policy bundle (deflate=${deflate}): ${issuesOf(result)}`);
        assert.deepEqual(result.signatureEntries, []);
    }
    for (const [label, options, expected] of [
        ["stale (pre-policy) bundle", { manifestText: manifest('android:allowBackup="true"'), rulesText: null, legacyText: null },
            /allowBackup is "true".*dataExtractionRules must be.*lacks base\/res\/xml\/data_extraction_rules\.xml \(built before the backup policy; rebuild before upload\)/],
        ["compiled allowBackup true", { manifestText: manifest(GOOD_ATTRS.replace('allowBackup="false"', 'allowBackup="true"')) }, /AAB manifest: android:allowBackup is "true"/],
        ["compiled allowBackup unset", { manifestText: manifest(GOOD_ATTRS.replace('android:allowBackup="false" ', "")) }, /defaults to true/],
        ["compiled backupAgent", { manifestText: manifest(`${GOOD_ATTRS} android:backupAgent=".Agent"`) }, /backupAgent must not be set/],
        ["compiled rules weaker than source", { rulesText: rules(excludes(), excludes(BACKUP_DOMAINS.filter((d) => d !== "external"))) },
            /device-transfer>: domains not excluded at path "\.": external.*differs from the source rules/],
        ["compiled legacy rules missing", { legacyText: null }, /lacks base\/res\/xml\/backup_rules\.xml/],
        ["manifest missing", { manifestText: null }, /lacks base\/manifest\/AndroidManifest\.xml/],
    ]) {
        const result = assessReleaseBundleBackupPolicy(bundle(options), withSource);
        assert.equal(result.ok, false, label);
        assert.match(issuesOf(result), expected, `${label}: ${issuesOf(result)}`);
    }
    {
        const garbage = zip([[MANIFEST, Buffer.from([0x0a, 0x7f, 0x01]), false]]);
        assert.match(issuesOf(assessReleaseBundleBackupPolicy(garbage)), /AAB base\/manifest\/AndroidManifest\.xml: Truncated/);
        assert.match(issuesOf(assessReleaseBundleBackupPolicy(Buffer.from("not a zip at all, definitely not"))), /unreadable/);
        assert.match(issuesOf(assessReleaseBundleBackupPolicy(Buffer.from("tiny"))), /unreadable/);
    }
    {
        const equivalentButDifferent = assessReleaseBundleBackupPolicy(bundle(), { ...withSource, sourceDataExtractionRules: rules(excludes(BACKUP_DOMAINS, "./")) });
        assert.equal(equivalentButDifferent.ok, false, "compiled rules must match the source exactly");
        assert.match(issuesOf(equivalentButDifferent), /data_extraction_rules\.xml differs from the source rules/);
        const signed = assessReleaseBundleBackupPolicy(bundle({ extra: [["META-INF/MANIFEST.MF", Buffer.from("m"), false], ["META-INF/UPLOAD.SF", Buffer.from("s"), false], ["META-INF/UPLOAD.RSA", Buffer.from("r"), false]] }), withSource);
        assert.equal(signed.ok, true, "signature presence is reported, not judged");
        assert.deepEqual(signed.signatureEntries, ["META-INF/UPLOAD.SF", "META-INF/UPLOAD.RSA"]);
        assert.deepEqual(listZipEntries(bundle()), ["base/dex/classes.dex", MANIFEST, AAB_DATA_EXTRACTION_RULES_ENTRY, AAB_FULL_BACKUP_CONTENT_ENTRY]);
    }

    const root = mkdtempSync(join(tmpdir(), "mdb-backup-policy-aab-"));
    const put = (rel, buf) => {
        mkdirSync(dirname(join(root, rel)), { recursive: true });
        writeFileSync(join(root, rel), buf);
    };
    put(APP_MANIFEST_REL, manifest(GOOD_ATTRS));
    put(DATA_EXTRACTION_RULES_REL, rules());
    put(FULL_BACKUP_CONTENT_REL, legacy());
    const bundleCheck = (policy) => policy.checks.find((c) => c.name === "local release AAB carries the backup policy");

    put(RELEASE_AAB_REL, bundle({ manifestText: manifest('android:allowBackup="true"'), rulesText: null, legacyText: null }));
    const withStaleBundle = assessAndroidBackupPolicy(root);
    assert.equal(withStaleBundle.ok, false, "stale local AAB is flagged");
    assert.equal(bundleCheck(withStaleBundle).ok, false);

    put(RELEASE_AAB_REL, bundle());
    const withFreshBundle = assessAndroidBackupPolicy(root);
    assert.equal(withFreshBundle.ok, true, JSON.stringify(withFreshBundle.checks));
    assert.match(bundleCheck(withFreshBundle).detail, /allowBackup=false.*match source; unsigned$/);

    put(FULL_BACKUP_CONTENT_REL, legacy(excludes(BACKUP_DOMAINS.filter((d) => d !== "root"))));
    assert.equal(bundleCheck(assessAndroidBackupPolicy(root)).ok, false, "source edited after the build: bundle no longer matches");
}

console.log("android-backup-policy.test.mjs PASS");
