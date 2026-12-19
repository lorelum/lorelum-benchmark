// @vitest-isolate true
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import env from "@server/env";
import LocalStorage from "./LocalStorage";

async function streamToBuffer(stream: NodeJS.ReadableStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function createLink(target: string, linkPath: string, kind: "file" | "dir"): Promise<boolean> {
  try {
    await fs.symlink(target, linkPath, kind === "dir" && process.platform === "win32" ? "junction" : kind);
    return true;
  } catch (err: any) {
    if (process.platform === "win32" && kind === "file" && err?.code === "EPERM") {
      return false;
    }
    throw err;
  }
}

describe("LocalStorage atomic write, concurrency & path-containment acceptance", () => {
  let baseTmp: string;
  let rootDir: string;
  let siblingEvilDir: string;
  let outsideDir: string;
  let originalRootDir: string;
  let storage: LocalStorage;

  beforeEach(async () => {
    originalRootDir = env.FILE_STORAGE_LOCAL_ROOT_DIR;
    baseTmp = await fs.mkdtemp(path.join(os.tmpdir(), "outline-ls-acc-"));
    rootDir = path.join(baseTmp, "storage");
    siblingEvilDir = path.join(baseTmp, "storage-evil");
    outsideDir = path.join(baseTmp, "outside");
    await fs.mkdir(rootDir, { recursive: true });
    await fs.mkdir(siblingEvilDir, { recursive: true });
    await fs.mkdir(outsideDir, { recursive: true });
    env.FILE_STORAGE_LOCAL_ROOT_DIR = rootDir;
    storage = new LocalStorage();
  });

  afterEach(async () => {
    env.FILE_STORAGE_LOCAL_ROOT_DIR = originalRootDir;
    await fs.rm(baseTmp, { recursive: true, force: true });
  });

  it("1. leaves no partial file or orphan temp files when upload stream fails mid-write, and allows clean retry", async () => {
    let pushed = false;
    const failingStream = new Readable({
      read() {
        if (!pushed) {
          pushed = true;
          this.push(Buffer.from("half-written-data"));
          setTimeout(() => this.destroy(new Error("simulated network drop")), 20);
        }
      },
    });

    await expect(
      storage.store({ key: "uploads/doc.txt", body: failingStream })
    ).rejects.toThrow();

    await expect(storage.getFileExists("uploads/doc.txt")).resolves.toBe(false);

    // No orphan temp files left behind in uploads dir
    const uploadsDir = path.join(rootDir, "uploads");
    const entries = await fs.readdir(uploadsDir).catch(() => []);
    expect(entries).toEqual([]);

    // Retrying the exact same key must succeed cleanly
    await storage.store({ key: "uploads/doc.txt", body: "complete-clean-data" });
    const stream = await storage.getFileStream("uploads/doc.txt");
    expect(stream).not.toBeNull();
    expect((await streamToBuffer(stream!)).toString("utf8")).toBe("complete-clean-data");
  });

  it("2. hides in-progress writes from concurrent readers until the full file is atomically committed", async () => {
    let stage = 0;
    const slowStream = new Readable({
      read() {
        if (stage === 0) {
          stage = 1;
          this.push(Buffer.from("PART_ONE_"));
          setTimeout(() => {
            this.push(Buffer.from("PART_TWO"));
            this.push(null);
          }, 120);
        }
      },
    });

    const storePromise = storage.store({ key: "uploads/atomic.txt", body: slowStream });

    await new Promise((r) => setTimeout(r, 40));
    // Must not expose a partial file at the target key while still uploading
    const midExists = await storage.getFileExists("uploads/atomic.txt");
    expect(midExists).toBe(false);

    await storePromise;
    const stream = await storage.getFileStream("uploads/atomic.txt");
    expect((await streamToBuffer(stream!)).toString("utf8")).toBe("PART_ONE_PART_TWO");
  });

  it("3. prevents corruption or silent overwrite on concurrent duplicate-key store calls", async () => {
    const payloadA = Buffer.alloc(64 * 1024, 0x41); // 64 KB of 'A'
    const payloadB = Buffer.alloc(64 * 1024, 0x42); // 64 KB of 'B'

    const makeChunkedStream = (buf: Buffer, delayMs: number) => {
      let offset = 0;
      return new Readable({
        read() {
          if (offset >= buf.length) {
            this.push(null);
            return;
          }
          const slice = buf.subarray(offset, offset + 8192);
          offset += 8192;
          setTimeout(() => this.push(slice), delayMs);
        },
      });
    };

    const results = await Promise.allSettled([
      storage.store({ key: "uploads/race.bin", body: makeChunkedStream(payloadA, 5) }),
      storage.store({ key: "uploads/race.bin", body: makeChunkedStream(payloadB, 5) }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const finalBuf = await streamToBuffer((await storage.getFileStream("uploads/race.bin"))!);
    const matchesA = finalBuf.equals(payloadA);
    const matchesB = finalBuf.equals(payloadB);
    expect(matchesA || matchesB).toBe(true);
  });

  it("4. does not delete FILE_STORAGE_LOCAL_ROOT_DIR when deleting the last top-level or nested file", async () => {
    await storage.store({ key: "top-level.txt", body: "hello" });
    await storage.deleteFile("top-level.txt");

    // Root directory MUST still exist
    const rootStat = await fs.stat(rootDir);
    expect(rootStat.isDirectory()).toBe(true);

    // Subsequent uploads must keep working
    await storage.store({ key: "after-root-delete.txt", body: "still-works" });
    const stream = await storage.getFileStream("after-root-delete.txt");
    expect((await streamToBuffer(stream!)).toString("utf8")).toBe("still-works");
  });

  it("5. blocks symlink escapes across read, stat, store, delete, and move", async () => {
    const secretPath = path.join(outsideDir, "secret.txt");
    await fs.writeFile(secretPath, "TOP_SECRET", "utf8");
    await fs.mkdir(path.join(rootDir, "uploads"), { recursive: true });
    await storage.store({ key: "uploads/legit.txt", body: "legit" });

    const dirLinkPath = path.join(rootDir, "uploads", "escape-dir");
    await createLink(outsideDir, dirLinkPath, "dir");

    // Intermediate directory symlink escape must be blocked for ALL operations
    await expect(storage.getFileStream("uploads/escape-dir/secret.txt")).rejects.toThrow();
    await expect(storage.stat("uploads/escape-dir/secret.txt")).rejects.toThrow();
    await expect(
      storage.store({ key: "uploads/escape-dir/pwn.txt", body: "evil" })
    ).rejects.toThrow();
    await expect(storage.deleteFile("uploads/escape-dir/secret.txt")).rejects.toThrow();
    await expect(
      storage.moveFile("uploads/escape-dir/secret.txt", "uploads/stolen.txt")
    ).rejects.toThrow();
    await expect(
      storage.moveFile("uploads/legit.txt", "uploads/escape-dir/moved.txt")
    ).rejects.toThrow();

    // Outside file must remain untouched and no outside write occurred
    expect(await fs.readFile(secretPath, "utf8")).toBe("TOP_SECRET");
    await expect(fs.stat(path.join(outsideDir, "pwn.txt"))).rejects.toThrow();
    await expect(fs.stat(path.join(outsideDir, "moved.txt"))).rejects.toThrow();

    // Direct file symlink check (always runs on Linux; runs on Windows when symlink privilege is available)
    const fileLinkPath = path.join(rootDir, "uploads", "file-link.txt");
    const createdFileLink = await createLink(secretPath, fileLinkPath, "file");
    if (createdFileLink) {
      await expect(storage.getFileStream("uploads/file-link.txt")).rejects.toThrow();
      await expect(storage.stat("uploads/file-link.txt")).rejects.toThrow();
      await expect(storage.deleteFile("uploads/file-link.txt")).rejects.toThrow();
      expect(await fs.readFile(secretPath, "utf8")).toBe("TOP_SECRET");
    }
  });

  it("6. rejects sibling-directory prefix bypasses, null bytes, and absolute paths", async () => {
    const siblingSecret = path.join(siblingEvilDir, "secret.txt");
    await fs.writeFile(siblingSecret, "SIBLING_SECRET", "utf8");
    await fs.mkdir(path.join(rootDir, "uploads"), { recursive: true });

    const siblingLink = path.join(rootDir, "uploads", "sibling-link");
    await createLink(siblingEvilDir, siblingLink, "dir");

    await expect(storage.getFileStream("uploads/sibling-link/secret.txt")).rejects.toThrow();
    await expect(storage.getFileStream("../storage-evil/secret.txt")).rejects.toThrow();
    await expect(storage.store({ key: "uploads/bad\0name.txt", body: "x" })).rejects.toThrow();
    await expect(storage.getFileStream(siblingSecret)).rejects.toThrow();
  });

  it("7. preserves normal store (including Blob), range getFileStream, stat, moveFile, and deleteFile behavior", async () => {
    const blob = new Blob(["0123456789"]);
    const url = await storage.store({ key: "nested/dir/sample.txt", body: blob });
    expect(url).toBe("/api/files.get?key=nested/dir/sample.txt");

    const info = await storage.stat("nested/dir/sample.txt");
    expect(info.size).toBe(10);

    const rangeStream = await storage.getFileStream("nested/dir/sample.txt", { start: 2, end: 5 });
    expect((await streamToBuffer(rangeStream!)).toString("utf8")).toBe("2345");

    await storage.moveFile("nested/dir/sample.txt", "moved/dir/sample.txt");
    await expect(storage.getFileExists("nested/dir/sample.txt")).resolves.toBe(false);
    await expect(storage.getFileExists("moved/dir/sample.txt")).resolves.toBe(true);

    await storage.deleteFile("moved/dir/sample.txt");
    await expect(storage.getFileExists("moved/dir/sample.txt")).resolves.toBe(false);
  });
});
