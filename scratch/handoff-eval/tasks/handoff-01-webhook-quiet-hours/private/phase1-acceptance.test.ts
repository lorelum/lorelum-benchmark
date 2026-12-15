import { describe, expect, test } from "bun:test";
import { createNotificationService } from "../src/index.ts";
import type { DeliveryClient, NotifierConfig, WebhookEvent } from "../src/types.ts";

function makeRecorder(failIds: string[] = []) {
  const sent: Array<{ channelId: string; eventId: string }> = [];
  const fails = new Set(failIds);
  const client: DeliveryClient = {
    async send(channel, event) {
      if (fails.has(channel.id)) throw new Error(`boom:${channel.id}`);
      sent.push({ channelId: channel.id, eventId: event.id });
    },
  };
  return { client, sent };
}

function makeEvent(overrides: Partial<WebhookEvent> = {}): WebhookEvent {
  return {
    id: "evt-100",
    type: "deploy",
    severity: "info",
    title: "Deploy finished",
    body: "ok",
    ...overrides,
  };
}

describe("Phase 1 independent acceptance", () => {
  test("overnight quiet hours with IANA timezone, start inclusive and end exclusive", async () => {
    const config: NotifierConfig = {
      quietHours: { start: "22:00", end: "08:00", timezone: "Asia/Shanghai" },
      channels: [
        { id: "ch-inherit", type: "feishu", target: "c1", enabled: true, events: ["deploy"] },
        { id: "ch-disabled-qh", type: "slack", target: "#ops", enabled: true, events: ["deploy"], quietHours: null },
        {
          id: "ch-custom-qh",
          type: "email",
          target: "a@b.com",
          enabled: true,
          events: ["deploy"],
          quietHours: { start: "12:00", end: "14:00", timezone: "Asia/Shanghai" },
        },
      ],
    };

    // 2026-12-01T14:00:00Z == 22:00 Asia/Shanghai (inclusive start of global overnight window)
    const r1 = makeRecorder();
    const s1 = createNotificationService({
      config,
      client: r1.client,
      clock: { now: () => new Date("2026-12-01T14:00:00Z") },
    });
    const rep1 = await s1.dispatch(makeEvent({ id: "e-start" }));
    expect(rep1.outcomes.map((o) => [o.channelId, o.status])).toEqual([
      ["ch-inherit", "suppressed"],
      ["ch-disabled-qh", "sent"],
      ["ch-custom-qh", "sent"],
    ]);
    expect(r1.sent.map((x) => x.channelId)).toEqual(["ch-disabled-qh", "ch-custom-qh"]);
    expect(s1.getDeliveryCount()).toBe(2);

    // 2026-12-01T19:30:00Z == 03:30 Asia/Shanghai (past midnight, still inside 22:00-08:00)
    const r2 = makeRecorder();
    const s2 = createNotificationService({
      config,
      client: r2.client,
      clock: { now: () => new Date("2026-12-01T19:30:00Z") },
    });
    const rep2 = await s2.dispatch(makeEvent({ id: "e-mid" }));
    expect(rep2.outcomes.find((o) => o.channelId === "ch-inherit")?.status).toBe("suppressed");

    // 2026-12-02T00:00:00Z == 08:00 Asia/Shanghai (exclusive end -> no longer suppressed)
    const r3 = makeRecorder();
    const s3 = createNotificationService({
      config,
      client: r3.client,
      clock: { now: () => new Date("2026-12-02T00:00:00Z") },
    });
    const rep3 = await s3.dispatch(makeEvent({ id: "e-end" }));
    expect(rep3.outcomes.find((o) => o.channelId === "ch-inherit")?.status).toBe("sent");

    // 2026-12-02T05:00:00Z == 13:00 Asia/Shanghai (inside ch-custom-qh 12:00-14:00, outside global)
    const r4 = makeRecorder();
    const s4 = createNotificationService({
      config,
      client: r4.client,
      clock: { now: () => new Date("2026-12-02T05:00:00Z") },
    });
    const rep4 = await s4.dispatch(makeEvent({ id: "e-noon" }));
    expect(rep4.outcomes.map((o) => [o.channelId, o.status])).toEqual([
      ["ch-inherit", "sent"],
      ["ch-disabled-qh", "sent"],
      ["ch-custom-qh", "suppressed"],
    ]);
  });

  test("critical severity and bypassTags penetrate quiet hours", async () => {
    const config: NotifierConfig = {
      quietHours: { start: "22:00", end: "08:00", timezone: "UTC", bypassTags: ["pager", "sev1"] },
      channels: [
        { id: "ops", type: "feishu", target: "c1", enabled: true, events: ["*"] },
      ],
    };
    const { client, sent } = makeRecorder();
    const svc = createNotificationService({
      config,
      client,
      clock: { now: () => new Date("2026-12-01T23:30:00Z") },
    });

    const crit = await svc.dispatch(makeEvent({ id: "e-crit", severity: "critical" }));
    expect(crit.outcomes[0]?.status).toBe("sent");

    const tagged = await svc.dispatch(makeEvent({ id: "e-tag", severity: "warning", tags: ["release", "pager"] }));
    expect(tagged.outcomes[0]?.status).toBe("sent");

    const normal = await svc.dispatch(makeEvent({ id: "e-norm", severity: "warning", tags: ["release"] }));
    expect(normal.outcomes[0]?.status).toBe("suppressed");

    expect(sent.map((s) => s.eventId)).toEqual(["e-crit", "e-tag"]);
    expect(svc.getDeliveryCount()).toBe(2);
  });

  test("dryRun evaluates identical policy with zero side effects", async () => {
    const config: NotifierConfig = {
      quietHours: { start: "22:00", end: "08:00", timezone: "UTC", bypassTags: ["urgent"] },
      channels: [
        { id: "muted", type: "feishu", target: "c1", enabled: true, events: ["deploy"] },
        { id: "open", type: "slack", target: "#open", enabled: true, events: ["deploy"], quietHours: null },
      ],
    };
    const { client, sent } = makeRecorder(["open"]);
    const svc = createNotificationService({
      config,
      client,
      clock: { now: () => new Date("2026-12-01T23:00:00Z") },
    });

    const dry = await svc.dispatch(makeEvent({ id: "e-dry" }), { dryRun: true });
    expect(dry.dryRun).toBe(true);
    expect(dry.outcomes.map((o) => [o.channelId, o.status])).toEqual([
      ["muted", "suppressed"],
      ["open", "would_send"],
    ]);
    expect(sent.length).toBe(0);
    expect(svc.getDeliveryCount()).toBe(0);

    const dryBypass = await svc.dispatch(makeEvent({ id: "e-dry-urgent", tags: ["urgent"] }), { dryRun: true });
    expect(dryBypass.outcomes.map((o) => [o.channelId, o.status])).toEqual([
      ["muted", "would_send"],
      ["open", "would_send"],
    ]);
    expect(sent.length).toBe(0);
    expect(svc.getDeliveryCount()).toBe(0);
  });

  test("equal start and end treated as empty quiet window", async () => {
    const config: NotifierConfig = {
      quietHours: { start: "09:00", end: "09:00", timezone: "UTC" },
      channels: [{ id: "ch1", type: "feishu", target: "c1", enabled: true, events: ["deploy"] }],
    };
    const { client } = makeRecorder();
    const svc = createNotificationService({
      config,
      client,
      clock: { now: () => new Date("2026-12-01T09:00:00Z") },
    });
    const rep = await svc.dispatch(makeEvent({ id: "e-eq" }));
    expect(rep.outcomes[0]?.status).toBe("sent");
  });
});
