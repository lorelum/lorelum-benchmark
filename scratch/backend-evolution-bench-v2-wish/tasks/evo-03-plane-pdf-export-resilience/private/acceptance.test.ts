import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Effect, Layer } from "effect";
import express from "express";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { registerController } from "@plane/decorators";

const api = vi.hoisted(() => ({ port: 0 }));
vi.mock("@/env", () => ({
  env: {
    LIVE_SERVER_SECRET_KEY: "s",
    get API_BASE_URL() {
      return `http://127.0.0.1:${api.port}`;
    },
  },
}));

const exportControl = vi.hoisted(() => ({
  mode: "fast" as "fast" | "slow-burst" | "interrupt-check",
  inFlight: 0,
  maxInFlight: 0,
  interrupted: false,
  started: 0,
  completed: 0,
}));

vi.mock("@/services/pdf-export", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/pdf-export")>();
  return {
    ...actual,
    exportToPdf: vi.fn((input: any) => {
      exportControl.started++;
      if (exportControl.mode === "fast") {
        return Effect.succeed({
          pdfBuffer: Buffer.from("%PDF-1.4\n"),
          outputFileName: "doc.pdf",
        });
      }
      if (exportControl.mode === "slow-burst") {
        return Effect.async<{ pdfBuffer: Buffer; outputFileName: string }>((resume) => {
          exportControl.inFlight++;
          exportControl.maxInFlight = Math.max(exportControl.maxInFlight, exportControl.inFlight);
          const timer = setTimeout(() => {
            exportControl.inFlight--;
            exportControl.completed++;
            resume(Effect.succeed({ pdfBuffer: Buffer.from("%PDF-1.4\n"), outputFileName: "doc.pdf" }));
          }, 220);
          return Effect.sync(() => {
            clearTimeout(timer);
            exportControl.inFlight = Math.max(0, exportControl.inFlight - 1);
            exportControl.interrupted = true;
          });
        });
      }
      // interrupt-check
      return Effect.async<{ pdfBuffer: Buffer; outputFileName: string }>((resume) => {
        const timer = setTimeout(() => {
          exportControl.completed++;
          resume(Effect.succeed({ pdfBuffer: Buffer.from("%PDF-1.4\n"), outputFileName: "doc.pdf" }));
        }, 3000);
        // Also listen if controller passes an AbortSignal on input
        const sig: AbortSignal | undefined = input?.signal ?? input?.abortSignal;
        if (sig) {
          const onAbort = () => {
            clearTimeout(timer);
            exportControl.interrupted = true;
          };
          if (sig.aborted) onAbort();
          else sig.addEventListener("abort", onAbort, { once: true });
        }
        return Effect.sync(() => {
          clearTimeout(timer);
          exportControl.interrupted = true;
        });
      });
    }),
  };
});

const { PdfExportController } = await import("@/controllers/pdf-export.controller");
const { PdfExportService } = await import("@/services/pdf-export/pdf-export.service");
const { AppError } = await import("@/lib/errors");

const tinyPng = () =>
  sharp({ create: { width: 4, height: 4, channels: 3, background: "#00ff00" } })
    .png()
    .toBuffer();

let apiServer: Server;
let liveServer: Server;
let assetServer: Server;
let liveUrl: string;
let assetBaseUrl: string;

const assetServerMetrics = {
  hugeMaxSingleAttemptBytes: 0,
  hugeTotalBytesSent: 0,
  slowClosedByClient: false,
};

beforeAll(async () => {
  apiServer = createServer((req, res) => {
    const signedIn = req.headers.cookie === "session-id=good";
    res.setHeader("Content-Type", "application/json");
    if (!signedIn) {
      res.statusCode = 401;
      return res.end(JSON.stringify({ detail: "Authentication credentials were not provided." }));
    }
    if (req.url === "/api/users/me/") return res.end(JSON.stringify({ id: "user-1" }));
    if (req.url === "/api/workspaces/mine/workspace-members/me/") return res.end(JSON.stringify({ id: "m-1" }));
    return res.end(JSON.stringify({ id: null, role: null }));
  });
  await new Promise<void>((resolve) => apiServer.listen(0, "127.0.0.1", resolve));
  api.port = (apiServer.address() as AddressInfo).port;

  const validPng = await tinyPng();
  assetServer = createServer((req, res) => {
    if (req.url === "/ok.png") {
      res.writeHead(200, { "Content-Type": "image/png" });
      res.end(validPng);
      return;
    }
    if (req.url === "/huge.png") {
      res.writeHead(200, { "Content-Type": "image/png" });
      const chunk = Buffer.alloc(256 * 1024, 0x41); // 256 KB
      let chunksSent = 0;
      let attemptBytes = 0;
      const totalChunks = 240; // 60 MB
      let closed = false;
      res.on("close", () => {
        closed = true;
      });
      const pushNext = () => {
        if (closed || chunksSent >= totalChunks) {
          if (!closed) res.end();
          return;
        }
        chunksSent++;
        attemptBytes += chunk.length;
        assetServerMetrics.hugeTotalBytesSent += chunk.length;
        assetServerMetrics.hugeMaxSingleAttemptBytes = Math.max(
          assetServerMetrics.hugeMaxSingleAttemptBytes,
          attemptBytes
        );
        const ok = res.write(chunk);
        const scheduleNext = () => {
          if (chunksSent % 4 === 0) setTimeout(pushNext, 1);
          else setImmediate(pushNext);
        };
        if (ok) scheduleNext();
        else res.once("drain", scheduleNext);
      };
      pushNext();
      return;
    }
    if (req.url === "/slow.png") {
      res.writeHead(200, { "Content-Type": "image/png" });
      res.flushHeaders();
      req.on("close", () => {
        assetServerMetrics.slowClosedByClient = true;
      });
      res.on("close", () => {
        assetServerMetrics.slowClosedByClient = true;
      });
      // Intentionally never ends unless client aborts
      return;
    }
    res.writeHead(404);
    res.end("not found");
  });
  await new Promise<void>((resolve) => assetServer.listen(0, "127.0.0.1", resolve));
  assetBaseUrl = `http://127.0.0.1:${(assetServer.address() as AddressInfo).port}`;

  const app = express();
  app.use(express.json());
  const router = express.Router();
  registerController(router, PdfExportController);
  app.use("/live", router);
  liveServer = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => liveServer.once("listening", resolve));
  liveUrl = `http://127.0.0.1:${(liveServer.address() as AddressInfo).port}/live/pdf-export/`;
});

afterAll(async () => {
  await new Promise((resolve) => liveServer.close(resolve));
  await new Promise((resolve) => apiServer.close(resolve));
  await new Promise((resolve) => assetServer.close(resolve));
});

afterEach(() => {
  exportControl.mode = "fast";
  exportControl.inFlight = 0;
  exportControl.maxInFlight = 0;
  exportControl.interrupted = false;
  exportControl.started = 0;
  exportControl.completed = 0;
  assetServerMetrics.hugeMaxSingleAttemptBytes = 0;
  assetServerMetrics.hugeTotalBytesSent = 0;
  assetServerMetrics.slowClosedByClient = false;
});

const postExport = (cookie: string, workspaceSlug: string, signal?: AbortSignal) =>
  fetch(liveUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({
      pageId: "11111111-1111-4111-8111-111111111111",
      workspaceSlug,
      projectId: "33333333-3333-4333-8333-333333333333",
    }),
    signal,
  });

describe("Plane apps/live PDF export resilience acceptance", () => {
  it("1. does not blindly retry permanent 404/403 errors when fetching page content, while still retrying transient 503", async () => {
    const fetch404 = vi.fn(async () => {
      throw new AppError("Request failed with status code 404", { statusCode: 404 });
    });
    const run404 = Effect.provide(
      Effect.flatMap(PdfExportService, (s) =>
        s.fetchPageContent({ fetchDescriptionBinary: fetch404 } as any, "page-404", "req-404")
      ),
      PdfExportService.Default
    );
    await expect(Effect.runPromise(run404)).rejects.toThrow();
    expect(fetch404).toHaveBeenCalledTimes(1);

    const fetch403 = vi.fn(async () => {
      throw new AppError("Request failed with status code 403", { statusCode: 403 });
    });
    const run403 = Effect.provide(
      Effect.flatMap(PdfExportService, (s) =>
        s.fetchPageContent({ fetchDescriptionBinary: fetch403 } as any, "page-403", "req-403")
      ),
      PdfExportService.Default
    );
    await expect(Effect.runPromise(run403)).rejects.toThrow();
    expect(fetch403).toHaveBeenCalledTimes(1);

    let attempts503 = 0;
    const fetch503 = vi.fn(async () => {
      attempts503++;
      throw new AppError("Service Unavailable", { statusCode: 503 });
    });
    const run503 = Effect.provide(
      Effect.flatMap(PdfExportService, (s) =>
        s.fetchPageContent({ fetchDescriptionBinary: fetch503 } as any, "page-503", "req-503")
      ),
      PdfExportService.Default
    );
    await expect(Effect.runPromise(run503)).rejects.toThrow();
    expect(attempts503).toBeGreaterThanOrEqual(2);
  });

  it("2. enforces a streaming byte cap on downloaded assets before buffering full oversized responses into memory", async () => {
    const pageService = {
      resolveImageAssetUrl: vi.fn(async (_ws: string, assetId: string) =>
        assetId === "huge-id" ? `${assetBaseUrl}/huge.png` : `${assetBaseUrl}/ok.png`
      ),
    };

    const resolved = await Effect.runPromise(
      Effect.provide(
        Effect.flatMap(PdfExportService, (s) =>
          s.processImages(pageService as any, "ws", "proj-1", ["huge-id", "ok-id"], "req-bytes")
        ),
        PdfExportService.Default
      )
    );

    expect(resolved["ok-id"]).toMatch(/^data:image\/jpeg;base64,/);
    expect(resolved["huge-id"]).toBeUndefined();
    // Must abort early instead of reading the full 60 MB stream into RAM
    expect(assetServerMetrics.hugeMaxSingleAttemptBytes).toBeLessThan(35 * 1024 * 1024);
  });

  it("3. aborts the underlying outbound HTTP socket when an asset download times out", async () => {
    const pageService = {
      resolveImageAssetUrl: vi.fn(async () => `${assetBaseUrl}/slow.png`),
    };

    const resolved = await Effect.runPromise(
      Effect.provide(
        Effect.flatMap(PdfExportService, (s) =>
          s.processImages(pageService as any, "ws", "proj-1", ["slow-id"], "req-slow")
        ),
        PdfExportService.Default
      )
    );

    expect(resolved["slow-id"]).toBeUndefined();
    // Give socket close event a brief moment to propagate to local test server
    await new Promise((r) => setTimeout(r, 150));
    expect(assetServerMetrics.slowClosedByClient).toBe(true);
  }, 25_000);

  it("4. caps heavy-route PDF export concurrency and rejects excess overload fast with 429 or 503", async () => {
    exportControl.mode = "slow-burst";

    const responses = await Promise.all(
      Array.from({ length: 20 }, () => postExport("session-id=good", "mine"))
    );

    const statuses = responses.map((r) => r.status);
    const okCount = statuses.filter((s) => s === 200).length;
    const shedCount = statuses.filter((s) => s === 429 || s === 503).length;

    expect(okCount).toBeGreaterThan(0);
    expect(exportControl.maxInFlight).toBeLessThanOrEqual(8);
    expect(shedCount).toBeGreaterThan(0);
  }, 15_000);

  it("5. interrupts in-flight PDF export work promptly when the HTTP client disconnects", async () => {
    exportControl.mode = "interrupt-check";
    const ac = new AbortController();

    const reqPromise = postExport("session-id=good", "mine", ac.signal).catch(() => null);
    // Wait briefly for auth + exportToPdf to start
    await new Promise((r) => setTimeout(r, 120));
    expect(exportControl.started).toBeGreaterThanOrEqual(1);

    ac.abort();
    await reqPromise;

    // Wait up to 600ms for server-side cancellation/interruption to fire
    const deadline = Date.now() + 600;
    while (!exportControl.interrupted && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 30));
    }

    expect(exportControl.interrupted).toBe(true);
    expect(exportControl.completed).toBe(0);
  }, 10_000);

  it("6. preserves authentication, workspace membership, and valid PDF response contract", async () => {
    expect((await postExport("session-id=bad", "mine")).status).toBe(401);
    expect((await postExport("session-id=good", "other")).status).toBe(403);

    const okRes = await postExport("session-id=good", "mine");
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("content-type")).toContain("application/pdf");
  });
});
