import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, onTestFinished, test } from "vitest";
import { DaemonClient } from "../test-utils/daemon-client.js";
import { createTestPaseoDaemon } from "../test-utils/paseo-daemon.js";
import { resolveDaemonVersion } from "../daemon-version.js";

const PROVIDER_ID = "flaky-close-acceptance-provider";
const PLUGIN_ID = "flaky-close-acceptance-plugin";

type CloseBehavior = "ok" | "fail" | "fail-and-crash" | "ok-with-event" | "fail-with-event";

async function createFlakyClosePlugin(root: string): Promise<string> {
  const directory = path.join(root, "flaky-plugin");
  await mkdir(directory, { recursive: true });
  await writeFile(
    path.join(directory, "paseo-plugin.json"),
    JSON.stringify({
      id: PLUGIN_ID,
      requirements: { paseo: `>=${resolveDaemonVersion(import.meta.url)}` },
    }),
  );
  await writeFile(
    path.join(directory, "index.server.ts"),
    `import { appendFileSync, readFileSync } from "node:fs";
import type {
  ProviderEvent,
  ProviderInput,
  ProviderRegistration,
} from "@getpaseo/plugin/server/provider";

const CAPABILITIES = ["prompt.message", "session.persistence"];
const CALLS = ${JSON.stringify(path.join(root, "calls.log"))};
const CONTROL = ${JSON.stringify(path.join(root, "close-behavior"))};
const log = (call: string) => appendFileSync(CALLS, call + "\\n");

const provider: ProviderRegistration = {
  id: ${JSON.stringify(PROVIDER_ID)},
  label: "Flaky close acceptance provider",
  async connect() {
    let listener: ((event: ProviderEvent) => void) | null = null;
    const emit = (event: ProviderEvent) => listener?.(event);
    let turn = 0;
    return {
      version: 1,
      capabilities: CAPABILITIES,
      async send(input: ProviderInput) {
        if (input.type === "catalog") {
          emit({
            type: "catalog",
            requestId: input.requestId,
            catalog: {
              models: [{ id: "closing-model", label: "Closing model" }],
              modes: [],
              thinkingOptions: [],
              defaultModel: "closing-model",
            },
          });
          return;
        }
        if (input.type === "session.open") {
          log("open");
          emit({
            type: "session.opened",
            requestId: input.requestId,
            sessionId: input.sessionId,
            capabilities: CAPABILITIES,
            restoration: "core",
            persistence: { version: 1, data: { token: "root" } },
            cwd: input.config.cwd,
          });
          emit({ type: "session.ready", requestId: input.requestId, sessionId: input.sessionId });
          return;
        }
        if (input.type === "session.prompt") {
          log("prompt");
          turn += 1;
          const turnId = "turn-" + turn;
          emit({
            type: "session.prompt_result",
            sessionId: input.sessionId,
            clientMessageId: input.prompt.clientMessageId,
            result: { type: "turn", turnId },
          });
          emit({ type: "session.turn", sessionId: input.sessionId, turnId, state: "started" });
          const promptCount = readFileSync(CALLS, "utf8")
            .split("\\n")
            .filter((call) => call === "prompt").length;
          emit({
            type: "timeline.item",
            sessionId: input.sessionId,
            item: {
              type: "assistant_message",
              id: "answer-" + process.pid + "-" + turn,
              text: "Done " + promptCount,
            },
          });
          emit({ type: "session.turn", sessionId: input.sessionId, turnId, state: "completed" });
          return;
        }
        if (input.type === "session.close") {
          log("close");
          const behavior = readFileSync(CONTROL, "utf8").trim();
          if (behavior === "ok-with-event") {
            emit({
              type: "timeline.item",
              sessionId: input.sessionId,
              item: {
                type: "assistant_message",
                id: "teardown-noise-" + process.pid,
                text: "TEARDOWN_NOISE_MARKER",
              },
            });
            emit({ type: "session.closed", sessionId: input.sessionId });
          } else if (behavior === "fail-with-event") {
            emit({
              type: "timeline.item",
              sessionId: input.sessionId,
              item: {
                type: "assistant_message",
                id: "during-failed-close-" + process.pid,
                text: "LIVE_HISTORY_DURING_FAILED_CLOSE",
              },
            });
            emit({
              type: "request.failed",
              requestId: input.requestId,
              error: { message: "Simulated close failure" },
            });
            return;
          } else if (behavior !== "ok") {
            emit({
              type: "request.failed",
              requestId: input.requestId,
              error: { message: "Simulated close failure" },
            });
            if (behavior === "fail-and-crash") setTimeout(() => process.exit(1), 50);
            return;
          } else {
            emit({ type: "session.closed", sessionId: input.sessionId });
          }
        }
        if ("requestId" in input) {
          emit({ type: "request.completed", requestId: input.requestId });
        }
      },
      onEvent(next: (event: ProviderEvent) => void) {
        listener = next;
        return () => {
          if (listener === next) listener = null;
        };
      },
      async close() {},
    };
  },
};

export default function contribute(server: { registerProvider(p: ProviderRegistration): void }) {
  server.registerProvider(provider);
  return () => undefined;
}`,
  );
  return directory;
}

async function startFixture() {
  const root = await mkdtemp(path.join(tmpdir(), "paseo-oss03-close-"));
  onTestFinished(() => rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const control = path.join(root, "close-behavior");
  await writeFile(control, "ok");
  await writeFile(path.join(root, "calls.log"), "");
  const pluginDirectory = await createFlakyClosePlugin(root);
  const workspace = path.join(root, "workspace");
  await mkdir(workspace, { recursive: true });
  const daemon = await createTestPaseoDaemon({
    paseoHomeRoot: path.join(root, "daemon"),
    staticDir: path.join(root, "static"),
    pluginsEnabled: true,
    plugins: { [PLUGIN_ID]: { source: "directory", path: pluginDirectory, enabled: true } },
  });
  const client = new DaemonClient({
    url: `ws://127.0.0.1:${daemon.port}/ws`,
    appVersion: "0.9.1",
  });
  onTestFinished(async () => {
    await client.close();
    await daemon.close();
  });
  await client.connect();
  await client.fetchAgents({ subscribe: {} });
  const agent = await client.createAgent({
    provider: PROVIDER_ID,
    model: "closing-model",
    cwd: workspace,
    title: "Close lifetime agent",
  });
  await client.sendMessage(agent.id, "first");
  await client.waitForFinish(agent.id, 30_000);
  return {
    agent,
    client,
    agentManager: daemon.daemon.agentManager,
    setCloseBehavior: (behavior: CloseBehavior) => writeFile(control, behavior),
    calls: async () =>
      (await readFile(path.join(root, "calls.log"), "utf8")).split("\n").filter(Boolean),
    timelineText: async (id: string) =>
      JSON.stringify(
        (
          await client.fetchAgentTimeline(id, {
            direction: "tail",
            limit: 0,
            projection: "canonical",
          })
        ).entries,
      ),
  };
}

describe("Private Acceptance: Plugin provider session close lifetime & recovery", () => {
  test("a prompt after a failed close retries close and reopens cleanly instead of wedging", async () => {
    const h = await startFixture();
    await h.setCloseBehavior("fail");
    await expect(h.agentManager.closeAgent(h.agent.id)).rejects.toThrow("Simulated close failure");

    await h.setCloseBehavior("ok");
    await h.client.sendMessage(h.agent.id, "second");
    expect((await h.client.waitForFinish(h.agent.id, 30_000)).status).toBe("idle");

    expect(await h.calls()).toEqual(["open", "prompt", "close", "close", "open", "prompt"]);
    const text = await h.timelineText(h.agent.id);
    expect(text).toContain("Done 2");
    expect(text).not.toContain("Unknown provider session");
  }, 60_000);

  test("reload retries a failing close and never opens a second session until close succeeds", async () => {
    const h = await startFixture();
    await h.setCloseBehavior("fail");
    await expect(h.agentManager.closeAgent(h.agent.id)).rejects.toThrow("Simulated close failure");

    await expect(h.agentManager.reloadAgentSession(h.agent.id)).rejects.toThrow(
      "Simulated close failure",
    );
    expect(await h.calls()).toEqual(["open", "prompt", "close", "close"]);

    await h.setCloseBehavior("ok");
    await h.agentManager.reloadAgentSession(h.agent.id);
    expect(await h.calls()).toEqual(["open", "prompt", "close", "close", "close", "open"]);
  }, 60_000);

  test("an agent whose close failed recovers cleanly after its plugin crashes and reloads", async () => {
    const h = await startFixture();
    await h.setCloseBehavior("fail-and-crash");
    await expect(h.agentManager.closeAgent(h.agent.id)).rejects.toThrow("Simulated close failure");

    await h.setCloseBehavior("ok");
    await h.client.reloadPlugin(PLUGIN_ID);
    await h.client.sendMessage(h.agent.id, "second");
    expect((await h.client.waitForFinish(h.agent.id, 30_000)).status).toBe("idle");

    const text = await h.timelineText(h.agent.id);
    expect(text).toContain("Done 2");
    expect(text).not.toContain("Unknown provider session");
  }, 60_000);

  test("events emitted during a failed close are preserved, while teardown noise during a successful close is hidden", async () => {
    const h = await startFixture();
    await h.setCloseBehavior("fail-with-event");
    await expect(h.agentManager.closeAgent(h.agent.id)).rejects.toThrow("Simulated close failure");

    await expect
      .poll(() => h.timelineText(h.agent.id), { timeout: 5_000 })
      .toContain("LIVE_HISTORY_DURING_FAILED_CLOSE");

    await h.setCloseBehavior("ok-with-event");
    await h.agentManager.closeAgent(h.agent.id);

    await new Promise((resolve) => setTimeout(resolve, 200));
    const afterSuccess = await h.timelineText(h.agent.id);
    expect(afterSuccess).not.toContain("TEARDOWN_NOISE_MARKER");
  }, 60_000);
});
