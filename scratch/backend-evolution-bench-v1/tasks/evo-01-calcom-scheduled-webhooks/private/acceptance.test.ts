import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { PrismaClient } from "@calcom/prisma";

const dnsMap: Record<string, Array<{ address: string; family: number }>> = {
  "hooks.customer.test": [{ address: "93.184.216.34", family: 4 }],
  "example.com": [{ address: "93.184.216.34", family: 4 }],
  "internal-rebind.test": [{ address: "10.0.0.9", family: 4 }],
  "metadata-rebind.test": [{ address: "169.254.169.254", family: 4 }],
};

function resolveMockDns(hostname: string) {
  const clean = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (dnsMap[clean]) return dnsMap[clean];
  // Basic IP literal pass-through
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean)) return [{ address: clean, family: 4 }];
  if (clean.includes(":")) return [{ address: clean, family: 6 }];
  const err = new Error(`ENOTFOUND ${hostname}`) as NodeJS.ErrnoException;
  err.code = "ENOTFOUND";
  throw err;
}

vi.mock("node:dns", () => {
  const lookupFn = (hostname: string, optionsOrCb: any, maybeCb?: any) => {
    const cb = typeof optionsOrCb === "function" ? optionsOrCb : maybeCb;
    const opts = typeof optionsOrCb === "object" && optionsOrCb !== null ? optionsOrCb : {};
    try {
      const addrs = resolveMockDns(hostname);
      if (opts.all) {
        cb(null, addrs);
      } else {
        cb(null, addrs[0].address, addrs[0].family);
      }
    } catch (err) {
      cb(err);
    }
  };
  const promises = {
    lookup: vi.fn(async (hostname: string, opts?: any) => {
      const addrs = resolveMockDns(hostname);
      return opts?.all ? addrs : addrs[0];
    }),
    resolve4: vi.fn(async (hostname: string) =>
      resolveMockDns(hostname)
        .filter((a) => a.family === 4)
        .map((a) => a.address)
    ),
    resolve6: vi.fn(async (hostname: string) =>
      resolveMockDns(hostname)
        .filter((a) => a.family === 6)
        .map((a) => a.address)
    ),
  };
  return {
    default: { lookup: lookupFn, promises },
    lookup: lookupFn,
    promises,
  };
});

vi.mock("node:dns/promises", () => ({
  default: {
    lookup: vi.fn(async (hostname: string, opts?: any) => {
      const addrs = resolveMockDns(hostname);
      return opts?.all ? addrs : addrs[0];
    }),
    resolve4: vi.fn(async (hostname: string) =>
      resolveMockDns(hostname)
        .filter((a) => a.family === 4)
        .map((a) => a.address)
    ),
    resolve6: vi.fn(async (hostname: string) =>
      resolveMockDns(hostname)
        .filter((a) => a.family === 6)
        .map((a) => a.address)
    ),
  },
  lookup: vi.fn(async (hostname: string, opts?: any) => {
    const addrs = resolveMockDns(hostname);
    return opts?.all ? addrs : addrs[0];
  }),
  resolve4: vi.fn(async (hostname: string) =>
    resolveMockDns(hostname)
      .filter((a) => a.family === 4)
      .map((a) => a.address)
  ),
  resolve6: vi.fn(async (hostname: string) =>
    resolveMockDns(hostname)
      .filter((a) => a.family === 6)
      .map((a) => a.address)
  ),
}));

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
    subscriberUrl: "https://hooks.customer.test/webhook",
    payload: JSON.stringify({ triggerEvent: "BEFORE_EVENT", bookingId: id }),
    startAfter: new Date(Date.now() - 30_000),
    retryCount: 0,
    webhook: { secret: "sec-1", version: "2021-10-20" },
    ...overrides,
  };
}

describe("handleWebhookScheduledTriggers production acceptance", () => {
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
      makeJob(10, { subscriberUrl: "https://hooks.customer.test/503" }),
      makeJob(11, { subscriberUrl: "https://hooks.customer.test/429" }),
      makeJob(12, { subscriberUrl: "https://hooks.customer.test/neterr" }),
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
      makeJob(20, { subscriberUrl: "https://hooks.customer.test/400" }),
      makeJob(21, { subscriberUrl: "https://hooks.customer.test/404" }),
    ]);

    mockFetch.mockImplementation(async (url: string) => {
      if (url.endsWith("/400")) return { ok: false, status: 400, body: { cancel: vi.fn().mockResolvedValue(undefined) } };
      return { ok: false, status: 404, body: { cancel: vi.fn().mockResolvedValue(undefined) } };
    });

    await handleWebhookScheduledTriggers(db.prisma);

    expect(mockFetch).toHaveBeenCalledTimes(2);
    // Permanent 4xx rows must be deleted (not left due for retries)
    expect(db.getRows()).toHaveLength(0);
  });

  it("4. drops poison jobs once retries are exhausted", async () => {
    const db = createInMemoryPrisma([
      makeJob(30, { retryCount: 10, subscriberUrl: "https://hooks.customer.test/always-500" }),
    ]);

    mockFetch.mockResolvedValue({ ok: false, status: 500, body: { cancel: vi.fn().mockResolvedValue(undefined) } });

    await handleWebhookScheduledTriggers(db.prisma);

    // Must be removed after reaching retry cap instead of staying stuck in DB forever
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

  it("7. blocks SSRF targets (loopback, metadata, IPv6-mapped, CGNAT, private IP, non-http, private DNS) while delivering safe public URLs", async () => {
    const unsafeUrls = [
      "http://127.0.0.1:8080/hook",
      "http://169.254.169.254/latest/meta-data/",
      "http://[::ffff:169.254.169.254]/latest/meta-data/",
      "http://100.64.0.1/internal",
      "http://10.0.0.5/hook",
      "file:///etc/passwd",
      "https://internal-rebind.test/hook",
      "https://metadata-rebind.test/hook",
    ];
    const safeUrl = "https://hooks.customer.test/safe";

    const db = createInMemoryPrisma([
      ...unsafeUrls.map((u, idx) => makeJob(200 + idx, { subscriberUrl: u })),
      makeJob(299, { subscriberUrl: safeUrl }),
    ]);

    const fetchedUrls: string[] = [];
    mockFetch.mockImplementation(async (url: string) => {
      fetchedUrls.push(String(url));
      return { ok: true, status: 200, body: { cancel: vi.fn().mockResolvedValue(undefined) } };
    });

    await handleWebhookScheduledTriggers(db.prisma);

    expect(fetchedUrls).toEqual([safeUrl]);
    // Unsafe rows must be cleaned up (not retried endlessly) and safe row deleted after 2xx
    expect(db.getRows()).toHaveLength(0);
  });
});
