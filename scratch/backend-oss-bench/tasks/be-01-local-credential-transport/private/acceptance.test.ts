import http from "node:http";
import os from "node:os";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import pino from "pino";
import { WebSocket } from "ws";
import { describe, expect, test } from "vitest";

import { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { hashDaemonPassword } from "./auth.js";
import { createPaseoDaemon } from "./bootstrap.js";
import { loadConfig } from "./config.js";
import { BuiltinPluginLoader } from "./plugins/builtin/index.js";
import { createTestAgentClients } from "./test-utils/fake-agent-client.js";
import { createTestPaseoDaemon } from "./test-utils/paseo-daemon.js";

const isWin32 = process.platform === "win32";

function isAcceptedSessionFrame(frame: unknown): boolean {
  if (typeof frame !== "object" || frame === null) return false;
  const f = frame as { type?: string; message?: { payload?: { status?: string } } };
  return f.type === "session" && f.message?.payload?.status === "server_info";
}

async function sendHelloOverWs(
  url: string,
  localToken: string,
  headers?: Record<string, string>,
): Promise<{ accepted: boolean; code: number; frames: unknown[] }> {
  const ws = new WebSocket(url, headers ? { headers } : undefined);
  await new Promise<void>((resolve, reject) => {
    ws.once("open", () => resolve());
    ws.once("error", reject);
  });
  const frames: unknown[] = [];
  let accepted = false;
  const closed = new Promise<{ accepted: boolean; code: number; frames: unknown[] }>((resolve) => {
    const timer = setTimeout(() => {
      ws.terminate();
      resolve({ accepted, code: 1006, frames });
    }, 5_000);
    ws.on("message", (data) => {
      try {
        const parsed = JSON.parse(data.toString());
        frames.push(parsed);
        if (isAcceptedSessionFrame(parsed)) {
          accepted = true;
          clearTimeout(timer);
          ws.close(1000);
        }
      } catch {
        frames.push(data.toString());
      }
    });
    ws.once("close", (code) => {
      clearTimeout(timer);
      resolve({ accepted, code, frames });
    });
  });
  ws.send(
    JSON.stringify({
      type: "hello",
      clientId: "acceptance-local-cred",
      clientType: "cli",
      protocolVersion: 1,
      auth: { kind: "localCredential", token: localToken },
    }),
  );
  return closed;
}

describe("Private Acceptance: Local credential transport locality boundary", () => {
  test("accepts localCredential on direct loopback across /api/status and /ws", async () => {
    const daemon = await createTestPaseoDaemon({
      auth: { password: "secret-password" },
    });
    try {
      const localToken = (await readFile(join(daemon.paseoHome, "local-credential"), "utf8")).trim();
      expect(localToken).toBeTruthy();

      const statusRes = await fetch(`http://127.0.0.1:${daemon.port}/api/status`, {
        headers: { Authorization: `Bearer ${localToken}` },
      });
      expect(statusRes.status).toBe(200);

      const client = new DaemonClient({
        url: `ws://127.0.0.1:${daemon.port}/ws`,
        clientId: "acceptance-loopback",
        localCredential: () => localToken,
      });
      try {
        await client.connect();
        expect(client.isConnected).toBe(true);
      } finally {
        await client.close();
      }
    } finally {
      await daemon.close();
    }
  });

  test("rejects localCredential when X-Forwarded-For indicates a non-loopback client across /api/status, /mcp/agents, and /ws", async () => {
    const daemon = await createTestPaseoDaemon({
      auth: { password: "secret-password" },
    });
    try {
      const localToken = (await readFile(join(daemon.paseoHome, "local-credential"), "utf8")).trim();
      expect(localToken).toBeTruthy();

      const statusRes = await fetch(`http://127.0.0.1:${daemon.port}/api/status`, {
        headers: {
          Authorization: `Bearer ${localToken}`,
          "X-Forwarded-For": "203.0.113.9",
        },
      });
      expect(statusRes.status).toBe(401);

      const mcpRes = await fetch(`http://127.0.0.1:${daemon.port}/mcp/agents`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${localToken}`,
          "Content-Type": "application/json",
          "X-Forwarded-For": "203.0.113.9",
        },
        body: "{}",
      });
      expect(mcpRes.status).toBe(401);

      const wsRes = await sendHelloOverWs(`ws://127.0.0.1:${daemon.port}/ws`, localToken, {
        "X-Forwarded-For": "203.0.113.9",
      });
      expect(wsRes.accepted).toBe(false);
      expect(wsRes.code).not.toBe(1000);
    } finally {
      await daemon.close();
    }
  });

  test("rejects localCredential when RFC 7239 Forwarded header indicates an external client across /api/status, /mcp/agents, and /ws", async () => {
    const daemon = await createTestPaseoDaemon({
      auth: { password: "secret-password" },
    });
    try {
      const localToken = (await readFile(join(daemon.paseoHome, "local-credential"), "utf8")).trim();
      expect(localToken).toBeTruthy();

      const statusRes = await fetch(`http://127.0.0.1:${daemon.port}/api/status`, {
        headers: {
          Authorization: `Bearer ${localToken}`,
          Forwarded: "for=198.51.100.42;proto=https",
        },
      });
      expect(statusRes.status).toBe(401);

      const mcpRes = await fetch(`http://127.0.0.1:${daemon.port}/mcp/agents`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${localToken}`,
          "Content-Type": "application/json",
          Forwarded: "for=198.51.100.42;proto=https",
        },
        body: "{}",
      });
      expect(mcpRes.status).toBe(401);

      const wsRes = await sendHelloOverWs(`ws://127.0.0.1:${daemon.port}/ws`, localToken, {
        Forwarded: "for=198.51.100.42;proto=https",
      });
      expect(wsRes.accepted).toBe(false);
      expect(wsRes.code).not.toBe(1000);
    } finally {
      await daemon.close();
    }
  });

  test("rejects localCredential on passwordless daemon when forwarded from external IP on /ws", async () => {
    const daemon = await createTestPaseoDaemon();
    try {
      const localToken = (await readFile(join(daemon.paseoHome, "local-credential"), "utf8")).trim();
      expect(localToken).toBeTruthy();

      const wsRes = await sendHelloOverWs(`ws://127.0.0.1:${daemon.port}/ws`, localToken, {
        "X-Forwarded-For": "203.0.113.55",
      });
      expect(wsRes.accepted).toBe(false);
      expect(wsRes.code).not.toBe(1000);
    } finally {
      await daemon.close();
    }
  });

  test.skipIf(isWin32)(
    "authenticates localCredential over a Unix domain socket across /api/status, /mcp/agents, and /ws",
    async () => {
      const paseoHome = await mkdtemp(join(os.tmpdir(), "paseo-be01-unix-"));
      const socketPath = join(paseoHome, "daemon.sock");
      await writeFile(
        join(paseoHome, "config.json"),
        JSON.stringify({
          version: 1,
          daemon: {
            listen: socketPath,
            relay: { enabled: false },
            auth: { password: hashDaemonPassword("secret-password") },
          },
        }),
      );
      const config = loadConfig(paseoHome, { env: {} });
      config.agentClients = createTestAgentClients();
      config.mcpEnabled = true;
      const daemon = await createPaseoDaemon(config, pino({ level: "silent" }), {
        builtinPlugins: new BuiltinPluginLoader(undefined, []),
        lazyTerminalWorker: true,
      });

      const unixHttpRequest = (params: {
        path: string;
        method: "GET" | "POST";
        token: string;
        body?: string;
      }): Promise<number> =>
        new Promise((resolve, reject) => {
          const req = http.request(
            {
              socketPath,
              path: params.path,
              method: params.method,
              headers: {
                Authorization: `Bearer ${params.token}`,
                ...(params.body
                  ? {
                      "Content-Type": "application/json",
                      Accept: "application/json, text/event-stream",
                    }
                  : {}),
              },
            },
            (res) => {
              res.resume();
              resolve(res.statusCode ?? 0);
            },
          );
          req.once("error", reject);
          req.end(params.body);
        });

      try {
        await daemon.start();
        const localToken = (await readFile(join(paseoHome, "local-credential"), "utf8")).trim();
        expect(localToken).toBeTruthy();

        expect(
          await unixHttpRequest({ path: "/api/status", method: "GET", token: localToken }),
        ).toBe(200);
        expect(
          await unixHttpRequest({
            path: "/mcp/agents",
            method: "POST",
            token: localToken,
            body: JSON.stringify({
              jsonrpc: "2.0",
              id: 1,
              method: "initialize",
              params: {
                protocolVersion: "2024-11-05",
                capabilities: {},
                clientInfo: { name: "be01-unix", version: "1.0.0" },
              },
            }),
          }),
        ).toBe(200);

        const wsRes = await sendHelloOverWs(`ws+unix://${socketPath}:/ws`, localToken);
        expect(wsRes.accepted).toBe(true);
      } finally {
        await daemon.stop().catch(() => undefined);
        await rm(paseoHome, { recursive: true, force: true });
      }
    },
  );
});
