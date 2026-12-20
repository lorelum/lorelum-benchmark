import { readdir } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { isGeneratedOutput, joinPath, listDirectories, pathExists, relativePath, sha256Text, workspaceRoot } from "./fs";
import { discoverTasks, type TaskLocation } from "./task-discovery";

type Snapshot = {
  version: 1;
  algorithm: "sha256";
  snapshot_id: string;
  files: Record<string, string>;
};

type SnapshotV2 = {
  version: 2;
  algorithm: "sha256-merkle";
  snapshot_id: string;
};

type CandidateLocation = {
  track: string;
  reference: string;
  path: string;
};

type SnapshotTarget =
  | { kind: "suite-task"; group: string; reference: string; path: string }
  | { kind: "incubator-candidate"; group: string; reference: string; path: string };

const argumentsList = Bun.argv.slice(2);
const writeMode = argumentsList.includes("--write");
const v2Mode = argumentsList.includes("--v2");
const incubatorMode = argumentsList.includes("--incubator");
const [group, reference] = argumentsList.filter((argument) => !argument.startsWith("--"));
const failures: string[] = [];

async function discoverCandidates(): Promise<CandidateLocation[]> {
  const candidates: CandidateLocation[] = [];
  for (const track of await listDirectories(joinPath(workspaceRoot, "incubator"))) {
    const candidatesPath = joinPath(workspaceRoot, "incubator", track);
    for (const candidate of await listDirectories(candidatesPath)) {
      candidates.push({ track, reference: candidate, path: joinPath(candidatesPath, candidate) });
    }
  }
  return candidates.sort((left, right) => left.reference.localeCompare(right.reference));
}

async function listSnapshotFiles(path: string, relative = ""): Promise<string[]> {
  const entries = await readdir(path, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const entryRelative = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await listSnapshotFiles(joinPath(path, entry.name), entryRelative));
    else if (entry.isFile()) files.push(entryRelative);
  }
  return files;
}

function snapshotDigestBytes(bytes: Uint8Array): Uint8Array {
  // Snapshot v1 follows the repository's text policy rather than the local
  // working-tree representation. Keep binary and invalid UTF-8 byte-exact.
  if (bytes.includes(0) || !bytes.includes(13)) return bytes;
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    // Valid UTF-8 is not sufficient to identify text: control-heavy payloads
    // can also decode successfully. Treat only printable text plus tab/LF/CR
    // as text, which keeps small binary payloads byte-exact.
    if ([...text].some((character) => {
      const codePoint = character.codePointAt(0)!;
      return codePoint < 0x20 && codePoint !== 0x09 && codePoint !== 0x0a && codePoint !== 0x0d;
    })) return bytes;
    const normalized = text.replace(/\r\n?/g, "\n");
    return new TextEncoder().encode(normalized);
  } catch {
    return bytes;
  }
}

async function snapshotFileDigest(path: string, canonicalizeText: boolean): Promise<string> {
  const bytes = new Uint8Array(await Bun.file(path).arrayBuffer());
  const content = canonicalizeText ? snapshotDigestBytes(bytes) : bytes;
  const digest = await crypto.subtle.digest("SHA-256", content);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function snapshotFiles(target: SnapshotTarget, canonicalizeText = true): Promise<Record<string, string>> {
  const files = await listSnapshotFiles(target.path);
  const included = files.filter((file) => {
    if (file === "private/snapshot.json") return false;
    const segments = file.split("/");
    if (isGeneratedOutput(segments)) return false;
    // 证据索引在候选输入执行后才写入，不得使该输入对应的快照失效。
    return target.kind !== "incubator-candidate" || !file.startsWith("private/evidence-index/");
  }).sort();
  return Object.fromEntries(await Promise.all(included.map(async (file) => [file, await snapshotFileDigest(joinPath(target.path, file), canonicalizeText)])));
}

async function snapshotId(files: Record<string, string>): Promise<string> {
  const content = new TextEncoder().encode(JSON.stringify(files));
  const digest = await crypto.subtle.digest("SHA-256", content);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function assertCanonicalPath(file: string, label: string): void {
  const normalized = file.replaceAll("\\", "/");
  if (isAbsolute(normalized)) throw new Error(`${label} must be relative: ${file}`);
  const segments = normalized.split("/");
  for (const segment of segments) {
    if (segment === "" || segment === "." || segment === "..") throw new Error(`${label} must be normalized: ${file}`);
  }
}

async function assertNoSymlinks(targetPath: string, relative = ""): Promise<void> {
  const entries = await readdir(targetPath, { withFileTypes: true });
  for (const entry of entries) {
    const entryRelative = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isSymbolicLink()) throw new Error(`symbolic link is not allowed: ${entryRelative}`);
    const entryPath = joinPath(targetPath, entry.name);
    if (entry.isDirectory()) {
      await assertNoSymlinks(entryPath, entryRelative);
    }
  }
}

async function canonicalTreeRoot(files: Record<string, string>): Promise<string> {
  const sorted = Object.keys(files).sort();
  if (sorted.length === 0) return sha256Text("");
  const leaves = await Promise.all(sorted.map(async (path) => {
    assertCanonicalPath(path, "canonical tree path");
    return `${path}\0${files[path]}`;
  }));
  const layer = await Promise.all(leaves.map((leaf) => sha256Text(leaf)));
  return combineTreeLayer(layer);
}

async function combineTreeLayer(layer: string[]): Promise<string> {
  if (layer.length === 1) return layer[0];
  const next: string[] = [];
  for (let index = 0; index < layer.length; index += 2) {
    const left = layer[index];
    const right = index + 1 < layer.length ? layer[index + 1] : left;
    next.push(await sha256Text(`${left}\0${right}`));
  }
  return combineTreeLayer(next);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

const allTasks: SnapshotTarget[] = (await discoverTasks()).map((task: TaskLocation) => ({
  kind: "suite-task",
  group: task.suite,
  reference: task.reference,
  path: task.path,
}));
const allCandidates: SnapshotTarget[] = (await discoverCandidates()).map((candidate) => ({
  kind: "incubator-candidate",
  group: candidate.track,
  reference: candidate.reference,
  path: candidate.path,
}));
const availableTargets = incubatorMode ? allCandidates : (group || reference ? allTasks : [...allTasks, ...allCandidates]);
const selectedTargets = availableTargets.filter((target) => (!group || target.group === group) && (!reference || target.reference === reference));
if ((group || reference) && selectedTargets.length === 0) {
  failures.push(`${incubatorMode ? "Candidate" : "Task"} not found: ${group ?? "*"} ${reference ?? "*"}`);
}

for (const target of selectedTargets) {
  const snapshotPath = joinPath(target.path, "private", "snapshot.json");
  let storedSnapshot: Record<string, unknown> | undefined;
  if (!writeMode && await pathExists(snapshotPath)) {
    try {
      const parsed = JSON.parse(await Bun.file(snapshotPath).text());
      if (!isRecord(parsed)) throw new Error("snapshot must be a JSON object");
      storedSnapshot = parsed;
    } catch (error) {
      failures.push(`Invalid snapshot ${relativePath(snapshotPath)}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
  }
  let files: Record<string, string>;
  let treeRoot: string | undefined;
  try {
    // During verification, the stored snapshot version owns the digest policy.
    // The CLI flag only selects the format for a new snapshot.
    const useV2Digest = writeMode ? v2Mode : storedSnapshot?.version === 2;
    files = await snapshotFiles(target, !useV2Digest);
    if (useV2Digest && writeMode) {
      await assertNoSymlinks(target.path);
      treeRoot = await canonicalTreeRoot(files);
    }
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
    continue;
  }
  if (v2Mode && writeMode) {
    const document: SnapshotV2 = { version: 2, algorithm: "sha256-merkle", snapshot_id: treeRoot! };
    await Bun.write(snapshotPath, `${JSON.stringify(document, null, 2)}\n`);
    console.log(`Wrote ${relativePath(snapshotPath)}`);
    continue;
  }

  const document: Snapshot = { version: 1, algorithm: "sha256", snapshot_id: await snapshotId(files), files };

  if (writeMode) {
    await Bun.write(snapshotPath, `${JSON.stringify(document, null, 2)}\n`);
    console.log(`Wrote ${relativePath(snapshotPath)}`);
    continue;
  }

  if (!storedSnapshot) {
    failures.push(`Missing snapshot: ${relativePath(snapshotPath)}`);
    continue;
  }

  const parsed = storedSnapshot;
  if (parsed.version === 2) {
    if (parsed.algorithm !== "sha256-merkle" || typeof parsed.snapshot_id !== "string") {
      failures.push(`Unsupported snapshot format: ${relativePath(snapshotPath)}`);
      continue;
    }
    try {
      await assertNoSymlinks(target.path);
      const expectedTreeRoot = await canonicalTreeRoot(files);
      if (parsed.snapshot_id !== expectedTreeRoot) {
        failures.push(`Snapshot mismatch: ${relativePath(snapshotPath)}/snapshot_id (expected ${parsed.snapshot_id}, recomputed ${expectedTreeRoot})`);
        for (const [path, hash] of Object.entries(files).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)) {
          failures.push(`  tree-leaf ${relativePath(target.path)}/${path}=${hash}`);
        }
      }
    } catch (error) {
      failures.push(error instanceof Error ? error.message : String(error));
    }
    continue;
  }

  if (parsed.version !== 1 || parsed.algorithm !== "sha256") {
    failures.push(`Unsupported snapshot format: ${relativePath(snapshotPath)}`);
    continue;
  }
  const expected = parsed as Snapshot;
  if (expected.snapshot_id !== document.snapshot_id) failures.push(`Snapshot mismatch: ${relativePath(snapshotPath)}/snapshot_id`);

  const expectedFiles = expected.files ?? {};
  const allFiles = new Set([...Object.keys(expectedFiles), ...Object.keys(files)]);
  for (const file of [...allFiles].sort()) {
    if (expectedFiles[file] !== files[file]) failures.push(`Snapshot mismatch: ${relativePath(target.path)}/${file}`);
  }
}

if (failures.length > 0) {
  console.error("Snapshot verification failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

if (!writeMode) console.log("Snapshots are intact.");
