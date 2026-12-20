/**
 * Android backup / device-transfer policy (10S.54). Pure checks over the app manifest, the
 * backup rule resources, and Gradle's merged manifests. No device, network, or Gradle access.
 *
 * Policy: no app data leaves the device through cloud backup (Auto Backup / Google Drive),
 * device-to-device transfer, or adb backup. On Android 12+ (targetSdk >= 31),
 * allowBackup="false" alone does not stop D2D transfer on some devices, and a missing
 * <device-transfer> section leaves D2D fully enabled.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";

export const APP_MANIFEST_REL = "android/app/src/main/AndroidManifest.xml";
export const DATA_EXTRACTION_RULES_REL = "android/app/src/main/res/xml/data_extraction_rules.xml";
export const FULL_BACKUP_CONTENT_REL = "android/app/src/main/res/xml/backup_rules.xml";
export const DATA_EXTRACTION_RULES_REF = "@xml/data_extraction_rules";
export const FULL_BACKUP_CONTENT_REF = "@xml/backup_rules";

/** Every storage domain the backup system can copy (Android Auto Backup docs). */
export const BACKUP_DOMAINS = [
    "root",
    "file",
    "database",
    "sharedpref",
    "external",
    "device_root",
    "device_file",
    "device_database",
    "device_sharedpref",
];
export const REQUIRED_TRANSFER_SECTIONS = ["cloud-backup", "device-transfer"];
export const ANDROID_VARIANTS = ["debug", "release"];
export const RELEASE_AAB_REL = "android/app/build/outputs/bundle/release/app-release.aab";
const AAB_MANIFEST_ENTRY = "base/manifest/AndroidManifest.xml";

const Variant = (v) => v[0].toUpperCase() + v.slice(1);

/** Gradle merged-manifest outputs (AGP 8.x). */
export function mergedManifestPaths(repoRoot, variant) {
    const base = join(repoRoot, "android/app/build/intermediates");
    return [
        join(base, "merged_manifest", variant, `process${Variant(variant)}MainManifest`, "AndroidManifest.xml"),
        join(base, "merged_manifests", variant, `process${Variant(variant)}Manifest`, "AndroidManifest.xml"),
    ];
}

/**
 * Minimal strict XML element parser: comments, declarations, and CDATA are dropped;
 * mismatched or unclosed tags throw.
 * @returns {{ name: string, attrs: Record<string, string>, children: any[] }}
 */
export function parseXmlElements(text) {
    const source = String(text)
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/<\?[\s\S]*?\?>/g, "")
        .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "")
        .replace(/<!DOCTYPE[^>]*>/gi, "");
    const root = { name: "#document", attrs: {}, children: [] };
    const stack = [root];
    const tag = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
    let cursor = 0;
    let match;
    while ((match = tag.exec(source))) {
        if (/</.test(source.slice(cursor, match.index))) {
            throw new Error("Malformed XML");
        }
        cursor = tag.lastIndex;
        const [, closing, name, rawAttrs, selfClosing] = match;
        if (closing) {
            const open = stack.pop();
            if (!open || open.name !== name || stack.length === 0) throw new Error(`Mismatched </${name}>`);
            continue;
        }
        const attrs = {};
        for (const a of rawAttrs.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
            attrs[a[1]] = a[2] ?? a[3];
        }
        const element = { name, attrs, children: [] };
        stack[stack.length - 1].children.push(element);
        if (!selfClosing) stack.push(element);
    }
    if (/</.test(source.slice(cursor))) throw new Error("Malformed XML");
    if (stack.length !== 1) throw new Error(`Unclosed <${stack[stack.length - 1].name}>`);
    return root;
}

function collect(node, name, out = []) {
    for (const child of node.children) {
        if (child.name === name) out.push(child);
        collect(child, name, out);
    }
    return out;
}

/** Accepts XML text or an already-decoded document (e.g. from {@link decodeProtoXml}). */
function safeParse(text, issues, label) {
    if (text && typeof text === "object" && text.name === "#document") {
        return text;
    }
    try {
        return parseXmlElements(text);
    }
    catch (error) {
        issues.push(`${label}: ${error.message}`);
        return null;
    }
}

/**
 * Every domain excluded at its root, and no <include> (an include switches the section
 * to allow-list mode and would let the named files through).
 */
function assessExcludeAll(section, label, issues) {
    if (collect(section, "include").length > 0) {
        issues.push(`${label}: contains <include>`);
    }
    const excluded = new Set(
        section.children
            .filter((c) => c.name === "exclude" && (c.attrs.path === "." || c.attrs.path === "./"))
            .map((c) => c.attrs.domain),
    );
    const missing = BACKUP_DOMAINS.filter((d) => !excluded.has(d));
    if (missing.length) {
        issues.push(`${label}: domains not excluded at path ".": ${missing.join(", ")}`);
    }
}

/** Application backup attributes in an app or merged manifest. */
export function assessManifestBackupAttributes(text, label = "manifest") {
    const issues = [];
    const doc = safeParse(text, issues, label);
    if (!doc) return { ok: false, issues };
    const apps = collect(doc, "application");
    if (apps.length !== 1) {
        issues.push(`${label}: expected exactly one <application>, found ${apps.length}`);
        return { ok: false, issues };
    }
    const attrs = apps[0].attrs;
    if (attrs["android:allowBackup"] !== "false") {
        issues.push(`${label}: android:allowBackup is ${attrs["android:allowBackup"] === undefined ? "unset (defaults to true)" : `"${attrs["android:allowBackup"]}"`}`);
    }
    if (attrs["android:dataExtractionRules"] !== DATA_EXTRACTION_RULES_REF) {
        issues.push(`${label}: android:dataExtractionRules must be ${DATA_EXTRACTION_RULES_REF}`);
    }
    if (attrs["android:fullBackupContent"] !== FULL_BACKUP_CONTENT_REF) {
        issues.push(`${label}: android:fullBackupContent must be ${FULL_BACKUP_CONTENT_REF}`);
    }
    for (const attr of ["android:backupAgent", "android:fullBackupOnly", "android:backupInForeground"]) {
        if (attr in attrs) issues.push(`${label}: ${attr} must not be set`);
    }
    for (const attr of ["tools:replace", "tools:remove"]) {
        if (/allowBackup|dataExtractionRules|fullBackupContent/.test(attrs[attr] || "")) {
            issues.push(`${label}: ${attr} overrides a backup attribute`);
        }
    }
    return { ok: issues.length === 0, issues };
}

/** Android 12+ <data-extraction-rules>. */
export function assessDataExtractionRules(text, label = "data_extraction_rules.xml") {
    const issues = [];
    const doc = safeParse(text, issues, label);
    if (!doc) return { ok: false, issues };
    if (doc.children.length !== 1 || doc.children[0].name !== "data-extraction-rules") {
        issues.push(`${label}: root element must be <data-extraction-rules>`);
        return { ok: false, issues };
    }
    const rules = doc.children[0];
    for (const name of REQUIRED_TRANSFER_SECTIONS) {
        const sections = rules.children.filter((c) => c.name === name);
        if (sections.length !== 1) {
            issues.push(`${label}: expected exactly one <${name}> (a missing section leaves that mode fully enabled), found ${sections.length}`);
            continue;
        }
        assessExcludeAll(sections[0], `${label} <${name}>`, issues);
    }
    for (const section of rules.children.filter((c) => c.name === "cross-platform-transfer")) {
        assessExcludeAll(section, `${label} <cross-platform-transfer>`, issues);
    }
    const known = new Set([...REQUIRED_TRANSFER_SECTIONS, "cross-platform-transfer"]);
    for (const child of rules.children) {
        if (!known.has(child.name)) issues.push(`${label}: unexpected <${child.name}>`);
    }
    return { ok: issues.length === 0, issues };
}

/** Android 11 and lower <full-backup-content>. */
export function assessFullBackupContent(text, label = "backup_rules.xml") {
    const issues = [];
    const doc = safeParse(text, issues, label);
    if (!doc) return { ok: false, issues };
    if (doc.children.length !== 1 || doc.children[0].name !== "full-backup-content") {
        issues.push(`${label}: root element must be <full-backup-content>`);
        return { ok: false, issues };
    }
    assessExcludeAll(doc.children[0], label, issues);
    return { ok: issues.length === 0, issues };
}

/** Entry names from a ZIP central directory. */
export function listZipEntries(buffer) {
    const names = [];
    readZipEntry(buffer, null, names);
    return names;
}

/** Reads one entry from a ZIP archive (stored or deflated). Returns null if absent. */
export function readZipEntry(buffer, entryName, collectNames = null) {
    if (buffer.length < 22) throw new Error("Not a ZIP archive");
    const minEocd = Math.max(0, buffer.length - 0xffff - 22);
    let eocd = -1;
    for (let i = buffer.length - 22; i >= minEocd; i -= 1) {
        if (buffer.readUInt32LE(i) === 0x06054b50) {
            eocd = i;
            break;
        }
    }
    if (eocd < 0) throw new Error("Not a ZIP archive");
    const count = buffer.readUInt16LE(eocd + 10);
    let offset = buffer.readUInt32LE(eocd + 16);
    for (let n = 0; n < count; n += 1) {
        if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error("Corrupt ZIP central directory");
        const method = buffer.readUInt16LE(offset + 10);
        const compressedSize = buffer.readUInt32LE(offset + 20);
        const nameLength = buffer.readUInt16LE(offset + 28);
        const extraLength = buffer.readUInt16LE(offset + 30);
        const commentLength = buffer.readUInt16LE(offset + 32);
        const localOffset = buffer.readUInt32LE(offset + 42);
        const name = buffer.toString("utf8", offset + 46, offset + 46 + nameLength);
        collectNames?.push(name);
        if (entryName !== null && name === entryName) {
            const localNameLength = buffer.readUInt16LE(localOffset + 26);
            const localExtraLength = buffer.readUInt16LE(localOffset + 28);
            const start = localOffset + 30 + localNameLength + localExtraLength;
            const data = buffer.subarray(start, start + compressedSize);
            if (method === 0) return Buffer.from(data);
            if (method === 8) return inflateRawSync(data);
            throw new Error(`Unsupported ZIP method ${method}`);
        }
        offset += 46 + nameLength + extraLength + commentLength;
    }
    return null;
}

const ANDROID_NS = "http://schemas.android.com/apk/res/android";
const TOOLS_NS = "http://schemas.android.com/tools";

function readVarint(buf, start) {
    let value = 0;
    let scale = 1;
    let pos = start;
    for (;;) {
        if (pos >= buf.length || scale > 2 ** 56) throw new Error("Truncated protobuf varint");
        const byte = buf[pos++];
        value += (byte & 0x7f) * scale;
        if (!(byte & 0x80)) return [value, pos];
        scale *= 128;
    }
}

function protoFields(buf) {
    const fields = [];
    let pos = 0;
    while (pos < buf.length) {
        let key;
        [key, pos] = readVarint(buf, pos);
        const field = Math.floor(key / 8);
        const wire = key % 8;
        if (wire === 0) {
            let value;
            [value, pos] = readVarint(buf, pos);
            fields.push({ field, value });
        }
        else if (wire === 2) {
            let length;
            [length, pos] = readVarint(buf, pos);
            if (pos + length > buf.length) throw new Error("Truncated protobuf field");
            fields.push({ field, bytes: buf.subarray(pos, pos + length) });
            pos += length;
        }
        else if (wire === 1 || wire === 5) {
            pos += wire === 1 ? 8 : 4;
            if (pos > buf.length) throw new Error("Truncated protobuf field");
        }
        else {
            throw new Error(`Unsupported protobuf wire type ${wire}`);
        }
    }
    return fields;
}

const protoString = (fields, n) => {
    const f = fields.find((x) => x.field === n && x.bytes);
    return f ? f.bytes.toString("utf8") : "";
};

function decodeProtoElement(buf) {
    const fields = protoFields(buf);
    const element = { name: protoString(fields, 3), attrs: {}, children: [] };
    for (const f of fields) {
        if (f.field === 4 && f.bytes) {
            const a = protoFields(f.bytes);
            const ns = protoString(a, 1);
            const name = protoString(a, 2);
            const prefix = ns === ANDROID_NS ? "android:" : ns === TOOLS_NS ? "tools:" : ns ? `${ns}:` : "";
            element.attrs[`${prefix}${name}`] = protoString(a, 3);
        }
        else if (f.field === 5 && f.bytes) {
            const child = protoFields(f.bytes).find((x) => x.field === 1 && x.bytes);
            if (child) element.children.push(decodeProtoElement(child.bytes));
        }
    }
    if (!element.name) throw new Error("Protobuf XML element without a name");
    return element;
}

/**
 * Decodes aapt2 protobuf XML (AAB `base/manifest/AndroidManifest.xml`, `base/res/xml/*`):
 * XmlNode{element=1}, XmlElement{name=3, attribute=4, child=5},
 * XmlAttribute{namespace_uri=1, name=2, value=3 (raw source value)}.
 */
export function decodeProtoXml(buffer) {
    const root = protoFields(buffer).find((f) => f.field === 1 && f.bytes);
    if (!root) throw new Error("Not a protobuf XML document");
    return { name: "#document", attrs: {}, children: [decodeProtoElement(root.bytes)] };
}

/** `section|include-or-exclude|domain|path` rows, sorted, for comparing rule sets. */
export function summarizeBackupRules(doc) {
    const rows = [];
    const walk = (node, section) => {
        for (const child of node.children) {
            if (child.name === "include" || child.name === "exclude") {
                rows.push(`${section}|${child.name}|${child.attrs.domain ?? ""}|${child.attrs.path ?? ""}`);
            }
            else {
                walk(child, child.name);
            }
        }
    };
    walk(doc, "#document");
    return rows.sort();
}

export const AAB_DATA_EXTRACTION_RULES_ENTRY = "base/res/xml/data_extraction_rules.xml";
export const AAB_FULL_BACKUP_CONTENT_ENTRY = "base/res/xml/backup_rules.xml";
const SIGNATURE_ENTRY = /^META-INF\/[^/]+\.(SF|RSA|DSA|EC)$/i;

/**
 * Decodes the bundle's compiled manifest and backup rule resources and applies the same
 * policy as the source files. When source rule texts are given, the compiled rules must
 * match them exactly. Signature entries are reported, not judged.
 */
export function assessReleaseBundleBackupPolicy(aabBuffer, { sourceDataExtractionRules, sourceFullBackupContent } = {}) {
    const issues = [];
    let entries;
    try {
        entries = listZipEntries(aabBuffer);
    }
    catch (error) {
        return { ok: false, issues: [`AAB unreadable: ${error.message}`], signatureEntries: [] };
    }
    const signatureEntries = entries.filter((name) => SIGNATURE_ENTRY.test(name));
    const decode = (entry) => {
        const data = readZipEntry(aabBuffer, entry);
        if (!data) {
            issues.push(`AAB lacks ${entry} (built before the backup policy; rebuild before upload)`);
            return null;
        }
        try {
            return decodeProtoXml(data);
        }
        catch (error) {
            issues.push(`AAB ${entry}: ${error.message}`);
            return null;
        }
    };

    const manifest = decode(AAB_MANIFEST_ENTRY);
    if (manifest) issues.push(...assessManifestBackupAttributes(manifest, "AAB manifest").issues);

    for (const [entry, assess, source] of [
        [AAB_DATA_EXTRACTION_RULES_ENTRY, assessDataExtractionRules, sourceDataExtractionRules],
        [AAB_FULL_BACKUP_CONTENT_ENTRY, assessFullBackupContent, sourceFullBackupContent],
    ]) {
        const doc = decode(entry);
        if (!doc) continue;
        issues.push(...assess(doc, `AAB ${entry}`).issues);
        if (source !== undefined) {
            let sourceRows = null;
            try {
                sourceRows = summarizeBackupRules(parseXmlElements(source));
            }
            catch (error) {
                issues.push(`source for ${entry}: ${error.message}`);
            }
            if (sourceRows && JSON.stringify(sourceRows) !== JSON.stringify(summarizeBackupRules(doc))) {
                issues.push(`AAB ${entry} differs from the source rules (rebuild before upload)`);
            }
        }
    }
    return { ok: issues.length === 0, issues, signatureEntries };
}

function readIfExists(path) {
    return existsSync(path) ? readFileSync(path, "utf8") : null;
}

/**
 * @param {{ requireMerged?: boolean }} [options] requireMerged: fail when a variant's merged manifest is absent
 * @returns {{ ok: boolean, checks: { name: string, ok: boolean, detail: string }[] }}
 */
export function assessAndroidBackupPolicy(repoRoot, { requireMerged = false } = {}) {
    const checks = [];
    const add = (name, result, passDetail) => checks.push({ name, ok: result.ok, detail: result.ok ? passDetail : result.issues.join("; ") });
    const missing = (rel) => ({ ok: false, issues: [`${rel} missing`] });

    const manifest = readIfExists(join(repoRoot, APP_MANIFEST_REL));
    add("app manifest backup attributes", manifest === null ? missing(APP_MANIFEST_REL) : assessManifestBackupAttributes(manifest, "AndroidManifest.xml"),
        `allowBackup=false, ${DATA_EXTRACTION_RULES_REF}, ${FULL_BACKUP_CONTENT_REF}`);

    const extraction = readIfExists(join(repoRoot, DATA_EXTRACTION_RULES_REL));
    add("data extraction rules (Android 12+)", extraction === null ? missing(DATA_EXTRACTION_RULES_REL) : assessDataExtractionRules(extraction),
        `cloud-backup and device-transfer exclude all ${BACKUP_DOMAINS.length} domains`);

    const legacy = readIfExists(join(repoRoot, FULL_BACKUP_CONTENT_REL));
    add("full backup content (Android 11 and lower)", legacy === null ? missing(FULL_BACKUP_CONTENT_REL) : assessFullBackupContent(legacy),
        `excludes all ${BACKUP_DOMAINS.length} domains`);

    for (const variant of ANDROID_VARIANTS) {
        const found = mergedManifestPaths(repoRoot, variant).filter(existsSync);
        if (found.length === 0) {
            checks.push({
                name: `merged ${variant} manifest backup attributes`,
                ok: !requireMerged,
                detail: requireMerged ? "merged manifest not generated" : "not generated yet (run the Gradle manifest tasks to check)",
            });
            continue;
        }
        const issues = [];
        for (const path of found) {
            const result = assessManifestBackupAttributes(readFileSync(path, "utf8"), `merged ${variant}`);
            issues.push(...result.issues);
        }
        checks.push({
            name: `merged ${variant} manifest backup attributes`,
            ok: issues.length === 0,
            detail: issues.length ? issues.join("; ") : `${found.length} merged output(s) keep the policy`,
        });
    }

    const aabPath = join(repoRoot, RELEASE_AAB_REL);
    if (existsSync(aabPath)) {
        const bundle = assessReleaseBundleBackupPolicy(readFileSync(aabPath), {
            sourceDataExtractionRules: extraction ?? undefined,
            sourceFullBackupContent: legacy ?? undefined,
        });
        const signature = bundle.signatureEntries.length ? `signed (${bundle.signatureEntries.join(", ")})` : "unsigned";
        add("local release AAB carries the backup policy", bundle,
            `compiled manifest allowBackup=false with both rule references; compiled rules match source; ${signature}`);
    }
    else {
        checks.push({ name: "local release AAB carries the backup policy", ok: true, detail: "no local AAB" });
    }
    return { ok: checks.every((c) => c.ok), checks };
}
