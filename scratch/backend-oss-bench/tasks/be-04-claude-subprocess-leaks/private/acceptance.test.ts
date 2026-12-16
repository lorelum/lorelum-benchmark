import { EventEmitter } from "node:events";
import type { ChildProcess } from "node:child_process";
import type { Options, Query, SDKMessage, SDKUserMessage } from "@anthropic-ai/claude-agent-sdk";
import { afterEach, describe, expect, test, vi } from "vitest";
import { z } from "zod";

import { createTestLogger } from "../../../../test-utils/test-logger.js";
import * as spawnUtils from "../../../../utils/spawn.js";
import type { AgentManager } from "../../agent-manager.js";
import { generateStructuredAgentResponse } from "../../agent-response-loop.js";
import { ClaudeAgentClient } from "./agent.js";
import type { ClaudeQueryInput, ClaudeSpawnOptions } from "./query.js";

function createQueryMock(events: unknown[]): Query {
  let index = 0;
  return {
    next: vi.fn(async () =>
      index < events.length
        ? { done: false, value: events[index++] }
        : { done: true, value: undefined },
    ),
    return: vi.fn(async () => ({ done: true, value: undefined })),
    interrupt: vi.fn(async () => undefined),
    close: vi.fn(() => undefined),
    setPermissionMode: vi.fn(async () => undefined),
    setModel: vi.fn(async () => undefined),
    supportedModels: vi.fn(async () => [{ value: "opus", displayName: "Opus" }]),
    supportedCommands: vi.fn(async () => [{ name: "help", description: "Help" }]),
    rewindFiles: vi.fn(async () => ({ canRewind: true })),
    [Symbol.asyncIterator]() {
      return this;
    },
  } as Query;
}

function createChildProcessStub(): ChildProcess & {
  killSignals: Array<NodeJS.Signals | number | undefined>;
} {
  const child = new EventEmitter() as ChildProcess & {
    killSignals: Array<NodeJS.Signals | number | undefined>;
  };
  child.stderr = new EventEmitter() as ChildProcess["stderr"];
  child.killSignals = [];
  child.kill = vi.fn((signal?: NodeJS.Signals | number) => {
    child.killSignals.push(signal ?? "SIGTERM");
    child.emit("exit", null, typeof signal === "string" ? signal : "SIGTERM");
    return true;
  }) as unknown as ChildProcess["kill"];
  return child;
}

const SPAWN_OPTIONS: ClaudeSpawnOptions = {
  command: "node",
  args: ["claude.js"],
  cwd: process.cwd(),
  env: {},
  signal: new AbortController().signal,
};

function createWithdrawableQuery() {
  let wake: (() => void) | undefined;
  const queue: SDKMessage[] = [];
  const channel = { closed: false };
  const pump = (async function* () {
    while (!channel.closed) {
      const message = queue.shift();
      if (!message) {
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
        continue;
      }
      yield message;
    }
  })();
  const query = {
    next: () => pump.next(),
    return: async () => {
      channel.closed = true;
      wake?.();
      return pump.return(undefined);
    },
    close: () => {
      channel.closed = true;
      wake?.();
    },
    interrupt: vi.fn(async () => undefined),
    cancelAsyncMessage: vi.fn(async () => true),
    setPermissionMode: vi.fn(async () => undefined),
    setModel: vi.fn(async () => undefined),
    supportedModels: vi.fn(async () => []),
    supportedCommands: vi.fn(async () => []),
    [Symbol.asyncIterator]() {
      return this;
    },
  } as unknown as Query & {
    interrupt: ReturnType<typeof vi.fn>;
    cancelAsyncMessage: ReturnType<typeof vi.fn>;
  };
  return {
    query,
    push: (message: unknown) => {
      queue.push(message as SDKMessage);
      wake?.();
    },
  };
}

describe("Private Acceptance: Claude subprocess leaks & bounded headless generation", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test("two overlapping launches share a single Claude process and close tears it down cleanly", async () => {
    let releaseBinary!: () => void;
    const binaryGate = new Promise<void>((resolve) => {
      releaseBinary = resolve;
    });
    let binaryStarted!: () => void;
    const binaryEntered = new Promise<void>((resolve) => {
      binaryStarted = resolve;
    });

    const launchedOptions: Options[] = [];
    const child = createChildProcessStub();
    const queryFactory = vi.fn(({ options }: ClaudeQueryInput) => {
      launchedOptions.push(options);
      return createQueryMock([]);
    });
    vi.spyOn(spawnUtils, "spawnProcess").mockReturnValue(child);

    const client = new ClaudeAgentClient({
      logger: createTestLogger(),
      queryFactory,
      resolveBinary: async () => {
        binaryStarted();
        await binaryGate;
        return "/test/claude/bin";
      },
    });
    const session = await client.createSession({
      provider: "claude",
      cwd: process.cwd(),
    });

    try {
      const first = session.listCommands!();
      await binaryEntered;
      const second = session.listCommands!();
      releaseBinary();

      const [r1, r2] = await Promise.all([first, second]);
      expect(r1).toEqual(r2);
      expect(queryFactory).toHaveBeenCalledTimes(1);
      for (const opts of launchedOptions) {
        opts.spawnClaudeCodeProcess?.(SPAWN_OPTIONS);
      }
      expect(launchedOptions).toHaveLength(1);
    } finally {
      releaseBinary();
      await session.close();
    }
    expect(child.killSignals.length).toBeGreaterThan(0);
  });

  test("a setting change requested mid-launch retires the stale launch rather than leaking it", async () => {
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let firstEntered!: () => void;
    const firstStarted = new Promise<void>((resolve) => {
      firstEntered = resolve;
    });

    const launchedOptions: Options[] = [];
    const queries: Query[] = [];
    const queryFactory = vi.fn(({ options }: ClaudeQueryInput) => {
      launchedOptions.push(options);
      const q = createQueryMock([]);
      queries.push(q);
      return q;
    });
    vi.spyOn(spawnUtils, "spawnProcess").mockReturnValue(createChildProcessStub());

    const client = new ClaudeAgentClient({
      logger: createTestLogger(),
      queryFactory,
      resolveBinary: async () => {
        firstEntered();
        await firstGate;
        return "/test/claude/bin";
      },
    });
    const session = await client.createSession({
      provider: "claude",
      cwd: process.cwd(),
    });

    try {
      const first = session.listCommands!();
      await firstStarted;
      await session.setThinkingOption!("high");
      const second = session.listCommands!();
      releaseFirst();

      await Promise.all([first, second]);
      expect(queryFactory).toHaveBeenCalledTimes(2);
      expect(launchedOptions.map((o) => o.effort)).toEqual([undefined, "high"]);
      expect(queries[0].close).toHaveBeenCalled();
    } finally {
      releaseFirst();
      await session.close();
    }
  });

  test("a failed launch does not wedge subsequent option changes or retries", async () => {
    let launches = 0;
    const launchedOptions: Options[] = [];
    const queryFactory = vi.fn(({ options }: ClaudeQueryInput) => {
      launches += 1;
      launchedOptions.push(options);
      if (launches === 1) throw new Error("claude could not start");
      return createQueryMock([]);
    });
    vi.spyOn(spawnUtils, "spawnProcess").mockReturnValue(createChildProcessStub());

    const client = new ClaudeAgentClient({
      logger: createTestLogger(),
      queryFactory,
      resolveBinary: async () => "/test/claude/bin",
    });
    const session = await client.createSession({
      provider: "claude",
      cwd: process.cwd(),
    });

    try {
      await expect(session.listCommands!()).rejects.toThrow("claude could not start");
      await expect(session.applyOptions!({ allowedTools: ["Read"] })).resolves.toBeUndefined();
      await expect(session.listCommands!()).resolves.toBeDefined();
      expect(queryFactory).toHaveBeenCalledTimes(2);
      expect(launchedOptions.at(-1)?.allowedTools).toEqual(["Read"]);
    } finally {
      await session.close();
    }
  });

  test("withdrawing a prompt before Claude announces init restores idle stoppability", async () => {
    const withdrawn = createWithdrawableQuery();
    let nativeInput!: AsyncIterator<SDKUserMessage>;
    const session = await new ClaudeAgentClient({
      logger: createTestLogger(),
      resolveBinary: async () => "/test/claude/bin",
      queryFactory: ({ prompt }) => {
        if (typeof prompt === "string") throw new Error("Expected streaming input");
        nativeInput = prompt[Symbol.asyncIterator]();
        return withdrawn.query;
      },
    }).createSession({ provider: "claude", cwd: process.cwd() });

    try {
      await session.startTurn("hello before init");
      const prompt = await nativeInput.next();
      expect(prompt.done).toBe(false);

      await session.interrupt();

      await vi.waitFor(() => {
        expect(withdrawn.query.cancelAsyncMessage).toHaveBeenCalledWith(prompt.value.uuid);
      });
      await vi.waitFor(async () => {
        expect(await session.canStopRuntime!()).toBe(true);
      });
    } finally {
      await session.close();
    }
  });

  test("generateStructuredAgentResponse enforces a bounded default timeout and cleans up hung ephemeral agents", async () => {
    vi.useFakeTimers();
    const closed: string[] = [];
    const deleted: string[] = [];
    const manager = {
      createAgent: async () => ({ id: "ephemeral-hung-1" }),
      runAgent: () => new Promise<never>(() => {}),
      closeAgent: async (id: string) => {
        closed.push(id);
      },
      deleteAgentState: async (id: string) => {
        deleted.push(id);
      },
    } as unknown as AgentManager;

    const schema = z.object({ title: z.string() });
    const generation = generateStructuredAgentResponse({
      manager,
      agentConfig: { provider: "claude", cwd: process.cwd() },
      prompt: "Generate a title JSON",
      schema,
      maxRetries: 0,
    });
    const settled = expect(generation).rejects.toThrow();
    // Advance 10 minutes — any reasonable bounded timeout (e.g. 30s-5m) must fire and clean up
    await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    await settled;

    expect(closed).toEqual(["ephemeral-hung-1"]);
    expect(deleted).toEqual(["ephemeral-hung-1"]);
  });
});
