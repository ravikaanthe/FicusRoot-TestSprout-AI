/**
 * Installing the private Pro module into a Free install, safely.
 *
 * The public (npm/GitHub/zip) package contains NO Pro code. After a customer
 * activates, the license service hands them a signed Pro artifact: a zip (or,
 * for local staging/tests, a folder) containing
 *
 *   manifest.json   { format, name, version, coreVersion, files: [{path, sha256, size}] }
 *   manifest.sig    base64url Ed25519 signature over the exact manifest.json bytes
 *   payload/dist/src/pro/...   the compiled Pro module (overlays the toolkit)
 *   payload/skills/pro/...     the Pro skills
 *
 * Verification order is fail-closed and happens BEFORE anything is written
 * into the toolkit:
 *   1. manifest signature against a trusted public key (artifact-keys.ts)
 *   2. artifact/core version compatibility
 *   3. every payload file listed in the manifest, hash + size checked,
 *      no unlisted files, no path escaping the payload
 * Only then is the overlay swapped in, with the previous Pro overlay kept as
 * a backup so a failed activation can roll back byte for byte. The Free
 * edition keeps working at every step: a rejected artifact changes nothing.
 *
 * This module is part of the Free edition and contains no Pro logic - only
 * the names of the folders a Pro overlay may occupy.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { ARTIFACT_TRUSTED_KEYS } from './artifact-keys.js';
import { UserFacingError } from './errors.js';

export const ARTIFACT_FORMAT = 'testsprout-pro-artifact/1';
/** The only places a Pro overlay may write, relative to the toolkit root. */
export const PRO_OVERLAY_DIRS = ['dist/src/pro', 'skills/pro'] as const;

export interface ArtifactFileEntry {
  path: string;
  sha256: string;
  size: number;
}

export interface ArtifactManifest {
  format: string;
  name: string;
  /** Pro module version, e.g. "0.1.0" */
  version: string;
  /** Core (free package) version this artifact was built for, e.g. "0.1.0" */
  coreVersion: string;
  /** Signing key id, looked up in the trusted-keys registry */
  kid: string;
  createdAt: string;
  files: ArtifactFileEntry[];
}

export interface VerifyOptions {
  /** Core version of the running install; the artifact must match its major.minor */
  coreVersion: string;
  /** Trusted public keys by kid. Defaults to the shipped registry (empty until the key ceremony). */
  trustedKeys?: Record<string, string>;
  /**
   * Local staging only: accept an unsigned manifest. Never set this from a
   * customer-facing default; the CLI requires an explicit
   * --allow-unsigned-dev flag and prints a warning.
   */
  allowUnsignedDev?: boolean;
}

export interface VerifiedArtifact {
  manifest: ArtifactManifest;
  /** Payload files keyed by toolkit-relative path ("dist/src/pro/index.js") */
  files: Map<string, Buffer>;
  signed: boolean;
}

const sha256 = (b: Buffer) => crypto.createHash('sha256').update(b).digest('hex');

function fail(what: string, fix: string): never {
  throw new UserFacingError(what, fix);
}

/** "0.1.0" -> [0,1,0]; anything else is rejected rather than guessed. */
function parseVersion(v: string): [number, number, number] {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v);
  if (!m) fail(`The Pro download has an unknown version ("${v}").`, 'Download TestSprout again from https://ficusroot.us, or contact support.');
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

/** Same major.minor: patch releases of the core may reuse a Pro artifact. */
export function coreCompatible(artifactCore: string, core: string): boolean {
  const [aMaj, aMin] = parseVersion(artifactCore);
  const [cMaj, cMin] = parseVersion(core);
  return aMaj === cMaj && aMin === cMin;
}

/** A payload path is safe only inside the two overlay folders, with no escapes. */
export function isSafeOverlayPath(rel: string): boolean {
  if (!rel || rel.includes('\\') || rel.startsWith('/') || /^[a-zA-Z]:/.test(rel)) return false;
  const parts = rel.split('/');
  if (parts.some((p) => p === '' || p === '.' || p === '..')) return false;
  return PRO_OVERLAY_DIRS.some((d) => rel.startsWith(`${d}/`));
}

/** Reads a zip (stored or deflated entries - what scripts/zip.mjs writes). */
export function readArtifactZip(file: string): Map<string, Buffer> {
  const buf = fs.readFileSync(file);
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) fail('The Pro download is not a valid TestSprout artifact.', 'Download it again from your activation page, or contact support.');
  const count = buf.readUInt16LE(eocd + 10);
  if (count > 500) fail('The Pro download has too many files.', 'Download it again from your activation page, or contact support.');
  let totalInflated = 0;
  let p = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) fail('The Pro download is damaged.', 'Download it again from your activation page, or contact support.');
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) fail('The Pro download is damaged.', 'Download it again from your activation page, or contact support.');
    const dataStart = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    if (dataStart + size > buf.length) fail('The Pro download is truncated.', 'Download it again from your activation page, or contact support.');
    const raw = buf.subarray(dataStart, dataStart + size);
    let data: Buffer;
    try {
      data = method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: 20 * 1024 * 1024 }) : method === 0 ? Buffer.from(raw) : fail('The Pro download uses an unsupported format.', 'Download it again from your activation page, or contact support.');
    } catch (e) {
      if (e instanceof UserFacingError) throw e;
      fail('The Pro download is damaged.', 'Download it again from your activation page, or contact support.');
    }
    totalInflated += data!.length;
    if (totalInflated > 20 * 1024 * 1024) fail('The Pro download is larger than a Pro module can be.', 'Do not use this file. Download Pro again from your activation page, or contact support.');
    if (!name.endsWith('/')) {
      if (out.has(name)) fail('The Pro download is damaged (duplicate file).', 'Download it again from your activation page, or contact support.');
      out.set(name, data!);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

function readArtifactFolder(dir: string): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.isFile()) out.set(path.relative(dir, full).split(path.sep).join('/'), fs.readFileSync(full));
      else fail('The Pro download contains an unsupported file type.', 'Download it again from your activation page, or contact support.');
    }
  };
  walk(dir);
  return out;
}

/**
 * Verifies an artifact (zip file or folder) without writing anything.
 * Throws UserFacingError with a plain-English fix on any problem.
 */
export function verifyArtifact(artifactPath: string, o: VerifyOptions): VerifiedArtifact {
  if (!fs.existsSync(artifactPath)) {
    fail(`No Pro download found at ${artifactPath}.`, 'Use the file from your activation page, or run the activation again.');
  }
  const entries = fs.statSync(artifactPath).isDirectory() ? readArtifactFolder(artifactPath) : readArtifactZip(artifactPath);
  const manifestBytes = entries.get('manifest.json');
  if (!manifestBytes) fail('The Pro download is missing its manifest.', 'Download it again from your activation page, or contact support.');

  let manifest: ArtifactManifest;
  try {
    manifest = JSON.parse(manifestBytes.toString('utf8')) as ArtifactManifest;
  } catch {
    fail('The Pro download manifest is damaged.', 'Download it again from your activation page, or contact support.');
  }
  const m = manifest!;
  if (m.format !== ARTIFACT_FORMAT || m.name !== 'testsprout-pro' || !Array.isArray(m.files) || !m.files.length) {
    fail('This file is not a TestSprout Pro download.', 'Use the file from your activation page, or contact support.');
  }
  parseVersion(m.version);
  if (!coreCompatible(m.coreVersion, o.coreVersion)) {
    fail(
      `This Pro download is for TestSprout core ${m.coreVersion}, but you have core ${o.coreVersion}.`,
      'Update TestSprout first (npx -y @ficusroot/testsprout setup), then activate again.',
    );
  }

  // 1. Signature over the exact manifest bytes, before trusting any of it.
  const sigText = entries.get('manifest.sig')?.toString('utf8').trim();
  const trusted = o.trustedKeys ?? ARTIFACT_TRUSTED_KEYS;
  let signed = false;
  if (sigText) {
    const pem = typeof m.kid === 'string' && Object.hasOwn(trusted, m.kid) ? trusted[m.kid] : undefined;
    if (!pem) {
      fail('This Pro download was signed with a key this version does not trust.', 'Update TestSprout (npx -y @ficusroot/testsprout setup), then activate again.');
    }
    let good: boolean;
    try {
      good = crypto.verify(null, manifestBytes, crypto.createPublicKey(pem!), Buffer.from(sigText, 'base64url'));
    } catch {
      good = false;
    }
    if (!good) fail('The Pro download failed its signature check, so nothing was installed.', 'Download it again from your activation page. If it keeps failing, contact support.');
    signed = true;
  } else if (!o.allowUnsignedDev) {
    fail('The Pro download is not signed, so nothing was installed.', 'Download it again from your activation page, or contact support.');
  }

  // 2. Every listed file present, inside the overlay folders, hash-checked.
  //    No unlisted payload files: what was signed is exactly what installs.
  const files = new Map<string, Buffer>();
  const listed = new Set<string>();
  for (const f of m.files) {
    if (!f || typeof f.path !== 'string' || typeof f.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(f.sha256) || !Number.isInteger(f.size) || f.size < 0) {
      fail('The Pro download manifest is damaged.', 'Download it again from your activation page, or contact support.');
    }
    if (!isSafeOverlayPath(f.path)) fail(`The Pro download tries to write outside its folder (${f.path}).`, 'Do not use this file. Download Pro again from your activation page, or contact support.');
    if (listed.has(f.path)) fail('The Pro download manifest lists a file twice.', 'Download it again from your activation page, or contact support.');
    listed.add(f.path);
    const data = entries.get(`payload/${f.path}`);
    if (!data) fail(`The Pro download is missing ${f.path}.`, 'Download it again from your activation page, or contact support.');
    if (data!.length !== f.size || sha256(data!) !== f.sha256) {
      fail(`The Pro download is damaged or was changed (${f.path}).`, 'Download it again from your activation page, or contact support.');
    }
    files.set(f.path, data!);
  }
  for (const name of entries.keys()) {
    if (name === 'manifest.json' || name === 'manifest.sig') continue;
    if (!name.startsWith('payload/') || !listed.has(name.slice('payload/'.length))) {
      fail(`The Pro download contains an unexpected file (${name}).`, 'Do not use this file. Download Pro again from your activation page, or contact support.');
    }
  }
  if (!files.has('dist/src/pro/index.js')) {
    fail('The Pro download is missing its main module.', 'Download it again from your activation page, or contact support.');
  }
  return { manifest: m, files, signed };
}

export interface InstallArtifactResult {
  version: string;
  signed: boolean;
  /** Call to restore the previous overlay exactly (e.g. license check failed). */
  rollback: () => void;
  /** Call once the new overlay is accepted: deletes the backup. */
  commit: () => void;
}

/**
 * Swaps a verified artifact's overlay into the toolkit. The previous overlay
 * (if any) is moved aside first; nothing else in the toolkit is touched, so
 * Free features and settings survive both install and rollback.
 */
/** Crash recovery: an uncommitted overlay swap is rolled back on the next run. */
export function recoverStaleBackups(toolkit: string): void {
  for (const rel of PRO_OVERLAY_DIRS) {
    const parent = path.join(toolkit, ...rel.split('/').slice(0, -1));
    const base = rel.split('/').pop()!;
    if (!fs.existsSync(parent)) continue;
    for (const name of fs.readdirSync(parent)) {
      if (!name.startsWith(`${base}.backup-`)) continue;
      const backup = path.join(parent, name);
      const dir = path.join(parent, base);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.renameSync(backup, dir);
    }
  }
}

function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i]! - pb[i]!;
  return 0;
}

export function installArtifact(toolkit: string, artifactPath: string, o: VerifyOptions): InstallArtifactResult {
  recoverStaleBackups(toolkit);
  const { manifest, files, signed } = verifyArtifact(artifactPath, o);
  // No silent downgrade to an older signed artifact (e.g. a leaked flawed build).
  try {
    const prev = JSON.parse(fs.readFileSync(path.join(toolkit, 'pro-artifact.json'), 'utf8')) as { version?: string };
    if (prev.version && compareVersions(manifest.version, prev.version) < 0 && !o.allowUnsignedDev) {
      fail(`This Pro download (${manifest.version}) is older than the Pro module already installed (${prev.version}).`, 'Download the current Pro module from your activation page, or contact support.');
    }
  } catch (e) {
    if (e instanceof UserFacingError) throw e;
    /* no previous record: first install */
  }
  const recordFile = path.join(toolkit, 'pro-artifact.json');
  const previousRecord = fs.existsSync(recordFile) ? fs.readFileSync(recordFile) : undefined;
  const stamp = `${process.pid}-${Date.now()}`;
  const backups: Array<{ dir: string; backup: string; existed: boolean }> = [];
  try {
    for (const rel of PRO_OVERLAY_DIRS) {
      const dir = path.join(toolkit, ...rel.split('/'));
      const backup = `${dir}.backup-${stamp}`;
      const existed = fs.existsSync(dir);
      if (existed) fs.renameSync(dir, backup);
      backups.push({ dir, backup, existed });
      fs.mkdirSync(dir, { recursive: true });
    }
    for (const [rel, data] of files) {
      const dest = path.join(toolkit, ...rel.split('/'));
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, data);
    }
    // Record what was installed, for doctor/support and future updates.
    fs.writeFileSync(
      recordFile,
      `${JSON.stringify({ name: manifest.name, version: manifest.version, coreVersion: manifest.coreVersion, kid: manifest.kid, signed, installedAt: new Date().toISOString() }, null, 2)}\n`,
    );
  } catch (e) {
    for (const b of backups.reverse()) {
      fs.rmSync(b.dir, { recursive: true, force: true });
      if (b.existed) fs.renameSync(b.backup, b.dir);
    }
    if (previousRecord) fs.writeFileSync(recordFile, previousRecord);
    else fs.rmSync(recordFile, { force: true });
    if (e instanceof UserFacingError) throw e;
    fail(`Could not install the Pro module: ${(e as Error).message}`, 'Close your AI tools (they may be using TestSprout) and run the activation again.');
  }
  let settled = false;
  return {
    version: manifest.version,
    signed,
    rollback: () => {
      if (settled) return;
      settled = true;
      for (const b of backups) {
        fs.rmSync(b.dir, { recursive: true, force: true });
        if (b.existed) fs.renameSync(b.backup, b.dir);
      }
      if (previousRecord) fs.writeFileSync(recordFile, previousRecord);
      else fs.rmSync(recordFile, { force: true });
    },
    commit: () => {
      if (settled) return;
      settled = true;
      for (const b of backups) fs.rmSync(b.backup, { recursive: true, force: true });
    },
  };
}
