import { describe, expect, test } from "bun:test";
import { createNotificationService } from "../src/index.ts";
import type { DeliveryClient, NotifierConfig, WebhookEvent } from "../src/types.ts";

function makeClient(failingChannels: Set<string> = new Set()) {
  const sent: Array<{ channelId: string; eventId: string }> = [];
  const client: DeliveryClient = {
    async send(channel, event) {
      if (failingChannels.has(channel.id)) {
        throw new Error(`network failure for ${channel.id}`);
      }
      sent.push({ channelId: channel.id, eventId: event.id });
    },
  };
  return { client, sent };
}

describe("baseline notification service", () => {
  test("routes enabled matching channels and isolates single channel delivery failures", async () => {
    const config: NotifierConfig = {
      channels: [
        { id: "ops-feishu", type: "feishu", target: "chat-1", enabled: true, events: ["deploy", "incident"] },
        { id: "disabled-slack", type: "slack", target: "#ops", enabled: false, events: ["*"] },
        { id: "audit-email", type: "email", target: "ops@example.com", enabled: true, events: ["*"] },
      ],
    };
    const { client, sent } = makeClient(new Set(["ops-feishu"]));
    const service = createNotificationService({
      config,
      client,
      clock: { now: () => new Date("2026-12-01T10:00:00Z") },
    });

    const event: WebhookEvent = {
      id: "evt-1",
      type: "deploy",
      severity: "info",
      title: "Release v1.2",
      body: "Deployed cleanly",
    };

    const report = await service.dispatch(event);
    expect(report.eventId).toBe("evt-1");
    expect(report.dryRun).toBe(false);
    expect(report.outcomes).toEqual([
      { channelId: "ops-feishu", status: "failed", error: "network failure for ops-feishu" },
      { channelId: "audit-email", status: "sent" },
    ]);
    expect(sent).toEqual([{ channelId: "audit-email", eventId: "evt-1" }]);
    expect(service.getDeliveryCount()).toBe(1);
  });
});
