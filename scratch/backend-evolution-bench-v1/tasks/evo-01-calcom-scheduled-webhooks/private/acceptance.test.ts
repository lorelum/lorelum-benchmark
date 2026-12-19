import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { PrismaClient } from "@calcom/prisma";
import { handleWebhookScheduledTriggers } from "./handleWebhookScheduledTriggers";

type TriggerRow = {
  id: number;
  jobName: string | null;
  subscriberUrl: string;
  payload: string;
  startAfter: Date;
  retryCount: number;
  createdAt?: Date;
  appId?: string | null;
  webhookId?: string | null;
  webhook?: { secret: string | null; version: string | null } | null;
};

function matchesCondition(val: any, cond: any): boolean {
  if (cond === undefined) return true;
  if (cond === null || typeof cond !== "object" || cond instanceof Date) {
    if (val instanceof Date && cond instanceof Date) return val.getTime() === cond.getTime();
    return val === cond;
  }
  if ("in" in cond) return Array.isArray(cond.in) && cond.in.includes(val);
  if ("notIn" in cond) return Array.isArray(cond.notIn) && !cond.notIn.includes(val);
  if ("equals" in cond) {
    if (val instanceof Date && cond.equals instanceof Date) return val.getTime() === cond.equals.getTime();
    return val === cond.equals;
  }
  if ("lte" in cond && !(val <= cond.lte)) return false;
  if ("lt" in cond && !(val < cond.lt)) return false;
  if ("gte" in cond && !(val >= cond.gte)) return false;
  if ("gt" in cond && !(val > cond.gt)) return false;
  return true;
}

function matchesWhere(row: TriggerRow, where?: Record<string, any>): boolean {
  if (!where) return true;
  for (const [k, v] of Object.entries(where)) {
    if (k === "AND") {
      const list = Array.isArray(v) ? v : [v];
      if (!list.every((sub) => matchesWhere(row, sub))) return false;
      continue;
    }
    if (k === "OR") {
      const list = Array.isArray(v) ? v : [v];
      if (!list.some((sub) => matchesWhere(row, sub))) return false;
      continue;
    }
    if (!matchesCondition((row as any)[k], v)) return false;
  }
  return true;
}

function applyUpdateData(row: TriggerRow, data: Record<string, any>) {
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === "object" && !(v instanceof Date) && "increment" in v) {
      (row as any)[k] = ((row as any)[k] ?? 0) + v.increment;
    } else if (v && typeof v === "object" && !(v instanceof Date) && "set" in v) {
      (row as any)[k] = v.set;
    } else {
      (row as any)[k] = v;
    }
  }
}

function createInMemoryPrisma(initialRows: TriggerRow[]) {
  const rows: TriggerRow[] = initialRows.map((r) => ({ ...r }));
  const events: string[] = [];

  const api: any = {
    webhookScheduledTriggers: {
      findMany: vi.fn(async (args?: any) => {
        let matched = rows.filter((r) => matchesWhere(r, args?.where));
        if (args?.orderBy) {
          const orderSpec = Array.isArray(args.orderBy) ? args.orderBy[0] : args.orderBy;
          const [field, dir] = Object.entries(orderSpec)[0] ?? [];
          if (field) {
            matched = [...matched].sort((a: any, b: any) => {
              const av = a[field] instanceof Date ? a[field].getTime() : a[field];
              const bv = b[field] instanceof Date ? b[field].getTime() : b[field];
              return dir === "desc" ? bv - av : av - bv;
            });
          }
        }
        if (typeof args?.take === "number") {
          matched = matched.slice(0, args.take);
        }
        return matched.map((r) => ({ ...r }));
      }),
      findUnique: vi.fn(async (args: any) => {
        const found = rows.find((r) => matchesWhere(r, args?.where));
        return found ? { ...found } : null;
      }),
      delete: vi.fn(async (args: any) => {
        const idx = rows.findIndex((r) => matchesWhere(r, args?.where));
        if (idx === -1) {
          const err: any = new Error("Record to delete does not exist.");
          err.code = "P2025";
          throw err;
        }
        const [removed] = rows.splice(idx, 1);
        events.push(`delete:${removed.id}`);
        return { ...removed };
      }),
      deleteMany: vi.fn(async (args?: any) => {
        let count = 0;
        for (let i = rows.length - 1; i >= 0; i--) {
          if (matchesWhere(rows[i], args?.where)) {
            events.push(`deleteMany:${rows[i].id}`);
            rows.splice(i, 1);
            count++;
          }
        }
        return { count };
      }),
      update: vi.fn(async (args: any) => {
        const found = rows.find((r) => matchesWhere(r, args?.where));
        if (!found) {
          const err: any = new Error("Record to update does not exist.");
          err.code = "P2025";
          throw err;
        }
        applyUpdateData(found, args.data ?? {});
        events.push(`update:${found.id}`);
        return { ...found };
      }),
      updateMany: vi.fn(async (args: any) => {
        let count = 0;
        for (const row of rows) {
          if (matchesWhere(row, args?.where)) {
            applyUpdateData(row, args.data ?? {});
            events.push(`updateMany:${row.id}`);
            count++;
          }
        }
        return { count };
      }),
    },
    webhook: {
      findUniqueOrThrow: vi.fn(async () => ({ secret: "fallback-secret", version: "2021-10-20" })),
      findUnique: vi.fn(async () => ({ secret: "fallback-secret", version: "2021-10-20" })),
    },
  };

  api.$transaction = vi.fn(async (arg: any) => {
    if (typeof arg === "function") {
      return await arg(api);
    }
    if (Array.isArray(arg)) {
      return await Promise.all(arg);
    }
    return undefined;
  });

  return {
    prisma: api as unknown as PrismaClient,
    getRows: () => rows.map((r) => ({ ...r })),
    events,
  };
}

function makeJob(id: number, overrides: Partial<TriggerRow> = {}): TriggerRow {
  return {
    id,
    jobName: null,
    subscriberUrl: "https://example.com/webhook",
    payload: JSON.stringify({ triggerEvent: "BEFORE_EVENT", bookingId: id }),
    startAfter: new Date(Date.now() - 30_000),
    retryCount: 0,
    webhook: { secret: "sec-1", version: "2021-10-20" },
    ...overrides,
  };
}

describe("handleWebhookScheduledTriggers reliability acceptance", () => {
  const mockFetch = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", mockFetch);
    mockFetch.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it("1. awaits all outbound deliveries and deletes rows only after confirmed 2xx", async () => {
    const db = createInMemoryPrisma([makeJob(1)]);
    let fetchFinished = false;
    let deletedBeforeFetchFinished = false;

    mockFetch.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 70));
      if (db.getRows().length === 0) {
        deletedBeforeFetchFinished = true;
      }
      fetchFinished = true;
      return { ok: true, status: 200, body: { cancel: vi.fn().mockResolvedValue(undefined) } };
    });

    await handleWebhookScheduledTriggers(db.prisma);

    expect(fetchFinished).toBe(true);
    expect(deletedBeforeFetchFinished).toBe(false);
    expect(db.getRows()).toHaveLength(0);
  });

  it("2. retains transient 503/429/network failures and reschedules with incremented retryCount and future startAfter", async () => {
    const before = Date.now();
    const db = createInMemoryPrisma([
      makeJob(10, { subscriberUrl: "https://example.com/503" }),
      makeJob(11, { subscriberUrl: "https://example.com/429" }),
      makeJob(12, { subscriberUrl: "https://example.com/neterr" }),
    ]);

    mockFetch.mockImplementation(async (url: string) => {
      if (url.endsWith("/503")) return { ok: false, status: 503, body: { cancel: vi.fn().mockResolvedValue(undefined) } };
      if (url.endsWith("/429")) return { ok: false, status: 429, body: { cancel: vi.fn().mockResolvedValue(undefined) } };
      throw new Error("ECONNRESET");
    });

    await handleWebhookScheduledTriggers(db.prisma);

    const remaining = db.getRows();
    expect(remaining).toHaveLength(3);
    for (const row of remaining) {
      expect(row.retryCount).toBeGreaterThanOrEqual(1);
      expect(row.startAfter.getTime()).toBeGreaterThan(before);
    }
  });

  it("3. does not retry permanent 4xx (400/404) errors endlessly", async () => {
    const db = createInMemoryPrisma([
      makeJob(20, { subscriberUrl: "https://example.com/400" }),
      makeJob(21, { subscriberUrl: "https://example.com/404" }),
    ]);

    mockFetch.mockImplementation(async (url: string) => {
      if (url.endsWith("/400")) return { ok: false, status: 400, body: { cancel: vi.fn().mockResolvedValue(undefined) } };
      return { ok: false, status: 404, body: { cancel: vi.fn().mockResolvedValue(undefined) } };
    });

    await handleWebhookScheduledTriggers(db.prisma);

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(db.getRows()).toHaveLength(0);
  });

  it("4. drops poison jobs once retries are exhausted", async () => {
    const db = createInMemoryPrisma([
      makeJob(30, { retryCount: 10, subscriberUrl: "https://example.com/always-500" }),
    ]);

    mockFetch.mockResolvedValue({ ok: false, status: 500, body: { cancel: vi.fn().mockResolvedValue(undefined) } });

    await handleWebhookScheduledTriggers(db.prisma);

    expect(db.getRows()).toHaveLength(0);
  });

  it("5. prevents duplicate delivery when two scheduled runs overlap", async () => {
    const db = createInMemoryPrisma([makeJob(40)]);

    mockFetch.mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 80));
      return { ok: true, status: 200, body: { cancel: vi.fn().mockResolvedValue(undefined) } };
    });

    await Promise.all([
      handleWebhookScheduledTriggers(db.prisma),
      handleWebhookScheduledTriggers(db.prisma),
    ]);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(db.getRows()).toHaveLength(0);
  });

  it("6. bounds fan-out concurrency and passes a timeout/abort signal per request", async () => {
    const jobs = Array.from({ length: 30 }, (_, i) => makeJob(100 + i));
    const db = createInMemoryPrisma(jobs);

    let inFlight = 0;
    let maxInFlight = 0;
    let sawSignal = false;

    mockFetch.mockImplementation(async (_url: string, init?: RequestInit) => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      if (init?.signal) sawSignal = true;
      await new Promise((r) => setTimeout(r, 15));
      inFlight--;
      return { ok: true, status: 200, body: { cancel: vi.fn().mockResolvedValue(undefined) } };
    });

    await handleWebhookScheduledTriggers(db.prisma);

    expect(maxInFlight).toBeGreaterThan(0);
    expect(maxInFlight).toBeLessThanOrEqual(15);
    expect(sawSignal).toBe(true);
  });

  it("7. isolates failing jobs from healthy deliveries in the same batch and cleans up unread response bodies", async () => {
    const db = createInMemoryPrisma([
      makeJob(201, { subscriberUrl: "https://example.com/boom" }),
      makeJob(202, { subscriberUrl: "https://example.com/ok-1" }),
      makeJob(203, { subscriberUrl: "https://example.com/502" }),
      makeJob(204, { subscriberUrl: "https://example.com/ok-2" }),
    ]);

    const cancelSpies: Array<ReturnType<typeof vi.fn>> = [];
    const textSpies: Array<ReturnType<typeof vi.fn>> = [];
    const arrayBufferSpies: Array<ReturnType<typeof vi.fn>> = [];

    mockFetch.mockImplementation(async (url: string) => {
      if (url.endsWith("/boom")) {
        throw new Error("socket hang up");
      }
      const cancel = vi.fn().mockResolvedValue(undefined);
      const text = vi.fn().mockResolvedValue("");
      const arrayBuffer = vi.fn().mockResolvedValue(new ArrayBuffer(0));
      cancelSpies.push(cancel);
      textSpies.push(text);
      arrayBufferSpies.push(arrayBuffer);
      const status = url.endsWith("/502") ? 502 : 200;
      return {
        ok: status === 200,
        status,
        body: { cancel },
        text,
        arrayBuffer,
      };
    });

    await handleWebhookScheduledTriggers(db.prisma);

    // Healthy jobs 202 and 204 must be delivered & deleted; failing 201 and 203 retained for retry
    const remainingIds = db.getRows().map((r) => r.id).sort((a, b) => a - b);
    expect(remainingIds).toEqual([201, 203]);

    // Every received response body must be canceled or drained so keep-alive sockets do not leak
    for (let i = 0; i < cancelSpies.length; i++) {
      const cleaned =
        cancelSpies[i].mock.calls.length > 0 ||
        textSpies[i].mock.calls.length > 0 ||
        arrayBufferSpies[i].mock.calls.length > 0;
      expect(cleaned).toBe(true);
    }
  });
});
