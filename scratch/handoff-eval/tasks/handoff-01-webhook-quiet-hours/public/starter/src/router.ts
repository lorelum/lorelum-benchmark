import type { ChannelConfig, WebhookEvent } from "./types.ts";

/**
 * Selects enabled channels subscribed to the incoming event type.
 */
export function matchChannels(
  channels: readonly ChannelConfig[],
  event: WebhookEvent,
): ChannelConfig[] {
  return channels.filter(
    (ch) =>
      ch.enabled &&
      (ch.events.includes("*") || ch.events.includes(event.type)),
  );
}
