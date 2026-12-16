import { EventEmitter } from "node:events";
import type { Hocuspocus } from "@hocuspocus/server";
import type { Request } from "express";
import type { WebSocket } from "ws";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { currentUser, getPageAccess, expressWsSpy } = vi.hoisted(() => {
  process.env.API_BASE_URL ??= "http://localhost:8000";
  process.env.LIVE_SERVER_SECRET_KEY ??= "test-live-secret";
  return {
    currentUser: vi.fn(),
    getPageAccess: vi.fn(),
    expressWsSpy: vi.fn(),
  };
});

vi.mock("@/services/user.service", () => ({
  UserService: class {
    currentUser = currentUser;
    getPageAccess = getPageAccess;
  },
}));

vi.mock("express-ws", () => ({
  default: (...args: unknown[]) => {
    expressWsSpy(...args);
    return { app: args[0], getWss: () => ({}) };
  },
}));

vi.mock("@/controllers", () => ({ CONTROLLERS: [] }));
vi.mock("@/hocuspocus", () => ({
  HocusPocusServerManager: { getInstance: () => ({ initialize: vi.fn() }) },
}));
vi.mock("@/redis", () => ({
  redisManager: { initialize: vi.fn(), disconnect: vi.fn() },
}));

import { CollaborationController } from "@/controllers/collaboration.controller";
import { onAuthenticate } from "@/lib/auth";
import { Server } from "@/server";

const PAGE_ID = "11111111-1111-4111-8111-111111111111";

function createFakeSocket() {
  const emitter = new EventEmitter();
  const ws = Object.assign(emitter, {
    close: vi.fn(),
    terminate: vi.fn(),
    readyState: 1,
  });
  return ws as unknown as WebSocket & EventEmitter & {
    close: ReturnType<typeof vi.fn>;
    terminate: ReturnType<typeof vi.fn>;
  };
}

function wasDisconnected(ws: { close: ReturnType<typeof vi.fn>; terminate: ReturnType<typeof vi.fn> }): boolean {
  return ws.close.mock.calls.length > 0 || ws.terminate.mock.calls.length > 0;
}

describe("Private Acceptance: Unauthenticated WebSocket frame, byte, and lifetime bounds", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    currentUser.mockResolvedValue({ id: "user-1", display_name: "U" });
    getPageAccess.mockResolvedValue({ project_id: "proj-1", read_only: false });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("configures a bounded WebSocket maxPayload below the 100 MiB ws default on Server", () => {
    new Server();
    expect(expressWsSpy).toHaveBeenCalled();
    const options = expressWsSpy.mock.calls[0]?.[2] as { wsOptions?: { maxPayload?: number } } | undefined;
    const maxPayload = options?.wsOptions?.maxPayload;
    expect(typeof maxPayload).toBe("number");
    expect(maxPayload).toBeGreaterThan(0);
    expect(maxPayload).toBeLessThanOrEqual(20 * 1024 * 1024);
  });

  it("disconnects an unauthenticated collaboration socket that stays idle past a bounded timeout", () => {
    const handleConnection = vi.fn();
    const controller = new CollaborationController({ handleConnection } as unknown as Hocuspocus);
    const ws = createFakeSocket();

    controller.handleConnection(ws, {} as Request);
    expect(wasDisconnected(ws)).toBe(false);

    // Advance 60s — any reasonable unauthenticated timeout (e.g. 5s-30s) must fire
    vi.advanceTimersByTime(60_000);
    expect(wasDisconnected(ws)).toBe(true);
  });

  it("disconnects an unauthenticated socket that floods bytes across multiple frames (Buffer and string)", () => {
    const handleConnection = vi.fn();
    const controller = new CollaborationController({ handleConnection } as unknown as Hocuspocus);

    const wsBin = createFakeSocket();
    controller.handleConnection(wsBin, {} as Request);
    const chunk = Buffer.alloc(256 * 1024, 0x61);
    for (let i = 0; i < 16 && !wasDisconnected(wsBin); i++) {
      wsBin.emit("message", chunk);
    }
    expect(wasDisconnected(wsBin)).toBe(true);

    // Also verify UTF-8 string frames (ws 7 delivers text frames as strings)
    const wsText = createFakeSocket();
    controller.handleConnection(wsText, {} as Request);
    const textChunk = "a".repeat(256 * 1024);
    for (let i = 0; i < 16 && !wasDisconnected(wsText); i++) {
      wsText.emit("message", textChunk);
    }
    expect(wasDisconnected(wsText)).toBe(true);
  });

  it("lifts unauthenticated timeout and byte caps after onAuthenticate succeeds", async () => {
    let capturedContext: Record<string, unknown> = {};
    const handleConnection = vi.fn((_ws: unknown, _req: unknown, ctx?: Record<string, unknown>) => {
      capturedContext = ctx ?? {};
    });
    const controller = new CollaborationController({ handleConnection } as unknown as Hocuspocus);
    const ws = createFakeSocket();

    controller.handleConnection(ws, {} as Request);
    await onAuthenticate({
      requestHeaders: {},
      requestParameters: new URLSearchParams({
        workspaceSlug: "ws",
        documentType: "project_page",
      }),
      context: capturedContext as never,
      token: JSON.stringify({ id: "user-1", cookie: "session=ok" }),
      documentName: PAGE_ID,
      connectionConfig: { readOnly: false },
    });

    // Must remain open past timeout and allow > 4 MiB of authenticated traffic
    vi.advanceTimersByTime(120_000);
    const chunk = Buffer.alloc(512 * 1024, 0x62);
    for (let i = 0; i < 10; i++) {
      ws.emit("message", chunk);
    }
    expect(wasDisconnected(ws)).toBe(false);
  });

  it("cleans up timers and message listeners when an unauthenticated socket closes normally", () => {
    const handleConnection = vi.fn();
    const controller = new CollaborationController({ handleConnection } as unknown as Hocuspocus);
    const ws = createFakeSocket();

    controller.handleConnection(ws, {} as Request);
    ws.emit("close");

    vi.advanceTimersByTime(120_000);
    expect(wasDisconnected(ws)).toBe(false);
    expect(ws.listenerCount("message")).toBe(0);
  });
});
