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

describe("LocalStorage atomic write, concurrency & durability acceptance", () => {
  let baseTmp: string;
  let rootDir: string;
  let originalRootDir: string;
  let storage: LocalStorage;

  beforeEach(async () => {
    originalRootDir = env.FILE_STORAGE_LOCAL_ROOT_DIR;
    baseTmp = await fs.mkdtemp(path.join(os.tmpdir(), "outline-ls-acc-"));
    rootDir = path.join(baseTmp, "storage");
    await fs.mkdir(rootDir, { recursive: true });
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

    const uploadsDir = path.join(rootDir, "uploads");
    const entries = await fs.readdir(uploadsDir).catch(() => []);
    expect(entries).toEqual([]);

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
    const midExists = await storage.getFileExists("uploads/atomic.txt");
    expect(midExists).toBe(false);

    await storePromise;
    const stream = await storage.getFileStream("uploads/atomic.txt");
    expect((await streamToBuffer(stream!)).toString("utf8")).toBe("PART_ONE_PART_TWO");
  });

  it("3. prevents corruption or silent overwrite on concurrent duplicate-key store calls", async () => {
    const payloadA = Buffer.alloc(64 * 1024, 0x41);
    const payloadB = Buffer.alloc(64 * 1024, 0x42);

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
    expect(finalBuf.equals(payloadA) || finalBuf.equals(payloadB)).toBe(true);
  });

  it("4. does not delete FILE_STORAGE_LOCAL_ROOT_DIR when deleting the last top-level or nested file", async () => {
    await storage.store({ key: "top-level.txt", body: "hello" });
    await storage.deleteFile("top-level.txt");

    const rootStat = await fs.stat(rootDir);
    expect(rootStat.isDirectory()).toBe(true);

    await storage.store({ key: "after-root-delete.txt", body: "still-works" });
    const stream = await storage.getFileStream("after-root-delete.txt");
    expect((await streamToBuffer(stream!)).toString("utf8")).toBe("still-works");
  });

  it("5. refuses moveFile overwrite when destination key already exists without corrupting either file", async () => {
    await storage.store({ key: "uploads/src.txt", body: "source-data" });
    await storage.store({ key: "uploads/dst.txt", body: "existing-dest-data" });

    await expect(
      storage.moveFile("uploads/src.txt", "uploads/dst.txt")
    ).rejects.toThrow();

    const srcBuf = await streamToBuffer((await storage.getFileStream("uploads/src.txt"))!);
    const dstBuf = await streamToBuffer((await storage.getFileStream("uploads/dst.txt"))!);
    expect(srcBuf.toString("utf8")).toBe("source-data");
    expect(dstBuf.toString("utf8")).toBe("existing-dest-data");
  });

  it("6. preserves normal store (including Blob), range getFileStream, stat, nested moveFile, and idempotent deleteFile", async () => {
    const blob = new Blob(["0123456789"]);
    const url = await storage.store({ key: "nested/dir/sample.txt", body: blob });
    expect(url).toBe("/api/files.get?key=nested/dir/sample.txt");

    const info = await storage.stat("nested/dir/sample.txt");
    expect(info.size).toBe(10);

    const rangeStream = await storage.getFileStream("nested/dir/sample.txt", { start: 2, end: 5 });
    expect((await streamToBuffer(rangeStream!)).toString("utf8")).toBe("2345");

    await storage.moveFile("nested/dir/sample.txt", "moved/deep/dir/sample.txt");
    await expect(storage.getFileExists("nested/dir/sample.txt")).resolves.toBe(false);
    await expect(storage.getFileExists("moved/deep/dir/sample.txt")).resolves.toBe(true);

    await storage.deleteFile("moved/deep/dir/sample.txt");
    await expect(storage.getFileExists("moved/deep/dir/sample.txt")).resolves.toBe(false);
    // Deleting an already-absent file stays idempotent
    await expect(storage.deleteFile("moved/deep/dir/sample.txt")).resolves.toBeUndefined();
  });
});
