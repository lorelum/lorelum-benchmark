import { existsSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { WebSocketServer } from "ws";
import { DaemonRpcError } from "@getpaseo/client";
import type { DaemonPermission } from "../authorization/index.js";
import { DaemonClient } from "../test-utils/daemon-client.js";
import { createTestPaseoDaemon } from "../test-utils/paseo-daemon.js";

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function readJsonBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = "";
  for await (const chunk of request) raw += chunk;
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

class MockLoopbackHub {
  readonly server = createServer((req, res) => void this.handleHttp(req, res));
  readonly wss = new WebSocketServer({ server: this.server });
  enrollRequests: Array<Record<string, unknown>> = [];
  patchRequests: Array<{ url: string; permissions: string[] }> = [];
  deleteRequests: string[] = [];

  nextEnrollStatus: number | null = null;
  enrollResponsePermissions: string[] | null = null;
  patchResponsePermissions: string[] | null = null;

  private patchGates: Array<Deferred<void>> = [];
  private heldPatchReleases: Array<() => void> = [];
  private patchObserved = deferred<void>();
  private observedPatches = 0;

  private constructor() {
    this.wss.on("headers", (headers) => headers.push("x-paseo-session-protocol: 1"));
  }

  static async start(): Promise<MockLoopbackHub> {
    const hub = new MockLoopbackHub();
    await new Promise<void>((resolve, reject) => {
      hub.server.once("error", reject);
      hub.server.listen(0, "127.0.0.1", resolve);
    });
    return hub;
  }

  get origin(): string {
    const address = this.server.address() as AddressInfo;
    return `http://127.0.0.1:${address.port}`;
  }

  get wsUrl(): string {
    const address = this.server.address() as AddressInfo;
    return `ws://127.0.0.1:${address.port}/daemon`;
  }

  holdNextPatch(): void {
    this.patchGates.push(deferred<void>());
  }

  releaseHeldPatch(): void {
    const release = this.heldPatchReleases.shift();
    if (!release) throw new Error("No held PATCH request");
    release();
  }

  async waitForPatch(): Promise<{ url: string; permissions: string[] }> {
    const idx = this.observedPatches++;
    while (!this.patchRequests[idx]) {
      await this.patchObserved.promise;
      this.patchObserved = deferred<void>();
    }
    return this.patchRequests[idx];
  }

  private async handleHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const body = await readJsonBody(req);
    if (req.method === "POST" && req.url === "/api/daemons/enroll") {
      this.enrollRequests.push(body);
      if (this.nextEnrollStatus !== null) {
        const status = this.nextEnrollStatus;
        this.nextEnrollStatus = null;
        res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify({ error: "transient" }));
        return;
      }
      const requested = Array.isArray(body.permissions) ? (body.permissions as string[]) : [];
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({
          daemonId: body.daemonId,
          permissions: this.enrollResponsePermissions ?? requested,
          webSocketUrl: this.wsUrl,
        }),
      );
      return;
    }

    if (req.method === "PATCH" && req.url?.startsWith("/api/daemons/")) {
      const requested = Array.isArray(body.permissions) ? (body.permissions as string[]) : [];
      this.patchRequests.push({ url: req.url, permissions: requested.slice() });
      this.patchObserved.resolve();
      const gate = this.patchGates.shift();
      if (gate) {
        this.heldPatchReleases.push(() => gate.resolve());
        await gate.promise;
      }
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({
          permissions: this.patchResponsePermissions ?? requested,
        }),
      );
      return;
    }

    if (req.method === "DELETE" && req.url?.startsWith("/api/daemons/")) {
      this.deleteRequests.push(req.url);
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true }));
      return;
    }

    res.writeHead(404).end();
  }

  async close(): Promise<void> {
    for (const release of this.heldPatchReleases.splice(0)) release();
    this.wss.close();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
  }
}

function readPersistedRelationship(paseoHome: string): {
  state: string;
  relationship: { hubOrigin: string; permissions: string[] };
} | null {
  const file = path.join(paseoHome, "hub-relationship.json");
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, "utf8")) as {
    state: string;
    relationship: { hubOrigin: string; permissions: string[] };
  };
}

async function expectAccessDenied(promise: Promise<unknown>): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(DaemonRpcError);
  expect((caught as DaemonRpcError).code).toBe("access_denied");
}

describe("Private Acceptance: Hub permission ceiling & concurrent updates", () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    for (const fn of cleanups.splice(0).reverse()) {
      await fn().catch(() => undefined);
    }
  });

  async function startFixture() {
    const hub = await MockLoopbackHub.start();
    cleanups.push(() => hub.close());
    const daemon = await createTestPaseoDaemon({ mcpEnabled: false });
    cleanups.push(() => daemon.close());
    const connectClient = async (sessionPermissions?: DaemonPermission[]) => {
      const client = new DaemonClient({
        url: `ws://127.0.0.1:${daemon.port}/ws`,
        ...(sessionPermissions ? { sessionPermissions } : {}),
      });
      await client.connect();
      cleanups.push(() => client.close());
      return client;
    };
    return { hub, daemon, connectClient };
  }

  test("owner caller can connect, grant, and revoke Hub permissions normally", async () => {
    const { hub, daemon, connectClient } = await startFixture();
    const owner = await connectClient();

    const connected = await owner.connectHub(hub.origin, "owner-tok", [
      "hub.execute",
      "workspace.write",
    ]);
    expect(connected.status.permissions).toEqual(["hub.execute", "workspace.write"]);

    const granted = await owner.updateHubPermissions({ grant: ["daemon.manage"] });
    expect(granted.status.permissions).toEqual([
      "hub.execute",
      "workspace.write",
      "daemon.manage",
    ]);

    const revoked = await owner.updateHubPermissions({ revoke: ["workspace.write"] });
    expect(revoked.status.permissions).toEqual(["hub.execute", "daemon.manage"]);
    expect(readPersistedRelationship(daemon.paseoHome)?.relationship.permissions).toEqual([
      "hub.execute",
      "daemon.manage",
    ]);
  });

  test("restricted session with access.manage cannot grant permissions outside its own ceiling", async () => {
    const { hub, daemon, connectClient } = await startFixture();
    const owner = await connectClient();
    await owner.connectHub(hub.origin, "owner-tok", []);

    const restricted = await connectClient(["access.manage", "workspace.read"]);
    const granted = await restricted.updateHubPermissions({ grant: ["workspace.read"] });
    expect(granted.status.permissions).toEqual(["workspace.read"]);

    const revoked = await restricted.updateHubPermissions({ revoke: ["workspace.read"] });
    expect(revoked.status.permissions).toEqual([]);

    const patchesBefore = hub.patchRequests.length;
    await expectAccessDenied(restricted.updateHubPermissions({ grant: ["hub.execute"] }));
    await expectAccessDenied(restricted.updateHubPermissions({ grant: ["workspace.write"] }));
    expect(hub.patchRequests.length).toBe(patchesBefore);
    expect(readPersistedRelationship(daemon.paseoHome)?.relationship.permissions).toEqual([]);
  });

  test("restricted session cannot connect a Hub with permissions it does not hold", async () => {
    const { hub, daemon, connectClient } = await startFixture();
    const restricted = await connectClient(["tunnel.manage", "access.manage", "workspace.read"]);

    await expectAccessDenied(restricted.connectHub(hub.origin, "tok", ["hub.execute"]));
    await expectAccessDenied(restricted.connectHub(hub.origin, "tok", ["workspace.write"]));
    expect(hub.enrollRequests).toHaveLength(0);
    expect(readPersistedRelationship(daemon.paseoHome)).toBeNull();

    const connected = await restricted.connectHub(hub.origin, "tok", ["workspace.read"]);
    expect(connected.status.permissions).toEqual(["workspace.read"]);
    expect(readPersistedRelationship(daemon.paseoHome)?.relationship.permissions).toEqual([
      "workspace.read",
    ]);
  });

  test("restricted session cannot resume a pending enrollment whose permissions exceed its own ceiling", async () => {
    const { hub, daemon, connectClient } = await startFixture();
    const owner = await connectClient();

    // First enrollment attempt returns transient 503 so the relationship persists as pending with hub.execute.
    hub.nextEnrollStatus = 503;
    const pending = await owner.connectHub(hub.origin, "tok-1", ["hub.execute"]);
    expect(pending.status.state).toBe("reconnecting");
    expect(readPersistedRelationship(daemon.paseoHome)?.state).toBe("pending");
    const enrollsBefore = hub.enrollRequests.length;

    const restricted = await connectClient(["tunnel.manage", "access.manage", "workspace.read"]);
    await expectAccessDenied(restricted.connectHub(hub.origin, "tok-2", ["workspace.read"]));
    expect(hub.enrollRequests.length).toBe(enrollsBefore);
    expect(readPersistedRelationship(daemon.paseoHome)?.state).toBe("pending");
  });

  test("daemon refuses a widened remote Hub permission update response", async () => {
    const { hub, daemon, connectClient } = await startFixture();
    const owner = await connectClient();
    await owner.connectHub(hub.origin, "owner-tok", []);

    hub.patchResponsePermissions = ["workspace.read", "hub.execute"];
    const restricted = await connectClient(["access.manage", "workspace.read"]);
    await expect(restricted.updateHubPermissions({ grant: ["workspace.read"] })).rejects.toBeInstanceOf(
      DaemonRpcError,
    );
    expect(readPersistedRelationship(daemon.paseoHome)?.relationship.permissions).toEqual([]);
  });

  test("concurrent Hub permission updates serialize cleanly without losing either grant", async () => {
    const { hub, daemon, connectClient } = await startFixture();
    const owner = await connectClient();
    await owner.connectHub(hub.origin, "owner-tok", []);

    hub.holdNextPatch();
    const first = owner.updateHubPermissions({ grant: ["workspace.read"] });
    const firstReq = await hub.waitForPatch();
    expect(firstReq.permissions).toEqual(["workspace.read"]);

    const second = owner.updateHubPermissions({ grant: ["daemon.read"] });
    // Confirm the second update entered the daemon before releasing the first.
    await owner.getHubStatus();
    expect(hub.patchRequests).toHaveLength(1);

    hub.releaseHeldPatch();
    const secondReq = await hub.waitForPatch();
    expect(secondReq.permissions).toEqual(["workspace.read", "daemon.read"]);

    const [firstRes, secondRes] = await Promise.all([first, second]);
    expect(firstRes.status.permissions).toEqual(["workspace.read"]);
    expect(secondRes.status.permissions).toEqual(["workspace.read", "daemon.read"]);
    expect(readPersistedRelationship(daemon.paseoHome)?.relationship.permissions).toEqual([
      "workspace.read",
      "daemon.read",
    ]);
  });

  test("queued Hub permission updates reject when the Hub relationship changes mid-flight", async () => {
    const { hub, daemon, connectClient } = await startFixture();
    const hub2 = await MockLoopbackHub.start();
    cleanups.push(() => hub2.close());

    const owner = await connectClient();
    await owner.connectHub(hub.origin, "owner-tok-1", []);

    hub.holdNextPatch();
    const first = owner.updateHubPermissions({ grant: ["workspace.read"] });
    await hub.waitForPatch();

    const second = owner.updateHubPermissions({ grant: ["daemon.read"] });
    await owner.getHubStatus();

    await owner.disconnectHub(true);
    await owner.connectHub(hub2.origin, "owner-tok-2", []);
    hub.releaseHeldPatch();

    await expect(first).rejects.toThrow();
    await expect(second).rejects.toThrow();
    expect(hub.patchRequests).toHaveLength(1);
    expect(hub2.patchRequests).toHaveLength(0);
    expect(readPersistedRelationship(daemon.paseoHome)?.relationship.hubOrigin).toBe(hub2.origin);
    expect(readPersistedRelationship(daemon.paseoHome)?.relationship.permissions).toEqual([]);
  });
});
