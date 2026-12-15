import { describe, expect, test } from "bun:test";
import { createNotificationService } from "../src/index.ts";
import type { DeliveryClient, NotifierConfig, WebhookEvent } from "../src/types.ts";

function makeHarness(initialIso: string, failIds: string[] = []) {
  let current = new Date(initialIso);
  const sent: Array<{ channelId: string; eventId: string }> = [];
  const fails = new Set(failIds);
  const client: DeliveryClient = {
    async send(channel, event) {
      if (fails.has(channel.id)) throw new Error(`fail:${channel.id}`);
      sent.push({ channelId: channel.id, eventId: event.id });
    },
  };
  return {
    clock: { now: () => new Date(current.getTime()) },
    setNow: (iso: string) => {
      current = new Date(iso);
    },
    client,
    sent,
  };
}

function makeEvent(overrides: Partial<WebhookEvent> = {}): WebhookEvent {
  return {
    id: "evt-p2",
    type: "deploy",
    severity: "info",
    title: "Release",
    body: "body",
    ...overrides,
  };
}

describe("Phase 2 independent acceptance", () => {
  test("snooze suppresses outside quiet hours, allows urgent bypass, expires at until, and supports clear", async () => {
    const config: NotifierConfig = {
      quietHours: { start: "22:00", end: "08:00", timezone: "UTC", bypassTags: ["pager"] },
      channels: [
        { id: "ch1", type: "feishu", target: "c1", enabled: true, events: ["deploy"] },
      ],
    };
    // 10:00 UTC (outside quiet hours)
    const h = makeHarness("2026-12-01T10:00:00Z");
    const svc = createNotificationService({ config, client: h.client, clock: h.clock }) as any;

    svc.snoozeChannel("ch1", "2026-12-01T11:00:00Z");

    // Dry-run and live agree while snoozed
    const dry = await svc.dispatch(makeEvent({ id: "e-dry-snooze" }), { dryRun: true });
    expect(dry.outcomes[0]).toMatchObject({ channelId: "ch1", status: "suppressed", reason: "snooze_suppressed" });
    expect(svc.getAuditLog()).toHaveLength(0);

    const live = await svc.dispatch(makeEvent({ id: "e-live-snooze" }));
    expect(live.outcomes[0]).toMatchObject({ channelId: "ch1", status: "suppressed", reason: "snooze_suppressed" });
    expect(h.sent).toHaveLength(0);

    // Critical bypasses snooze with urgent_bypass reason
    const crit = await svc.dispatch(makeEvent({ id: "e-crit-snooze", severity: "critical" }));
    expect(crit.outcomes[0]).toMatchObject({ channelId: "ch1", status: "sent", reason: "urgent_bypass" });

    // At exact untilIso -> snooze expired (half-open now < until)
    h.setNow("2026-12-01T11:00:00Z");
    const after = await svc.dispatch(makeEvent({ id: "e-after-exp" }));
    expect(after.outcomes[0]).toMatchObject({ channelId: "ch1", status: "sent", reason: "normal" });

    // Clear override immediately restores normal sending
    svc.snoozeChannel("ch1", "2026-12-01T12:00:00Z");
    svc.clearChannelOverride("ch1");
    const cleared = await svc.dispatch(makeEvent({ id: "e-cleared" }));
    expect(cleared.outcomes[0]).toMatchObject({ channelId: "ch1", status: "sent", reason: "normal" });

    // Audit log contains only non-dry-run entries in order
    const log = svc.getAuditLog();
    expect(log.map((e: any) => [e.eventId, e.status, e.reason])).toEqual([
      ["e-live-snooze", "suppressed", "snooze_suppressed"],
      ["e-crit-snooze", "sent", "urgent_bypass"],
      ["e-after-exp", "sent", "normal"],
      ["e-cleared", "sent", "normal"],
    ]);
  });

  test("unsuppressQuietHours lifts quiet hours, overrides snooze, and matches dryRun vs live reasons", async () => {
    const config: NotifierConfig = {
      quietHours: { start: "22:00", end: "08:00", timezone: "UTC" },
      channels: [
        { id: "ops", type: "slack", target: "#ops", enabled: true, events: ["deploy"] },
      ],
    };
    const h = makeHarness("2026-12-01T23:00:00Z");
    const svc = createNotificationService({ config, client: h.client, clock: h.clock }) as any;

    // Quiet hours active
    const q1 = await svc.dispatch(makeEvent({ id: "e-q1" }));
    expect(q1.outcomes[0]).toMatchObject({ status: "suppressed", reason: "quiet_hours_suppressed" });

    // Lift quiet hours until 23:30
    svc.unsuppressQuietHours("ops", "2026-12-01T23:30:00Z");
    const dryLift = await svc.dispatch(makeEvent({ id: "e-dry-lift" }), { dryRun: true });
    expect(dryLift.outcomes[0]).toMatchObject({ status: "would_send", reason: "quiet_hours_override" });

    const liveLift = await svc.dispatch(makeEvent({ id: "e-live-lift" }));
    expect(liveLift.outcomes[0]).toMatchObject({ status: "sent", reason: "quiet_hours_override" });

    // Snooze overwrites previous unsuppressQuietHours
    svc.snoozeChannel("ops", "2026-12-01T23:45:00Z");
    const snoozedAgain = await svc.dispatch(makeEvent({ id: "e-snooze-over" }));
    expect(snoozedAgain.outcomes[0]).toMatchObject({ status: "suppressed", reason: "snooze_suppressed" });

    // Delivery failure records delivery_failed reason in both report and audit log
    const hFail = makeHarness("2026-12-01T10:00:00Z", ["ops"]);
    const svcFail = createNotificationService({ config, client: hFail.client, clock: hFail.clock }) as any;
    const failed = await svcFail.dispatch(makeEvent({ id: "e-fail" }));
    expect(failed.outcomes[0]).toMatchObject({ status: "failed", reason: "delivery_failed" });
    expect(svcFail.getAuditLog()).toHaveLength(1);
    expect(svcFail.getAuditLog()[0]).toMatchObject({ eventId: "e-fail", status: "failed", reason: "delivery_failed" });
  });
});
