import type {
  ChannelConfig,
  ChannelOutcome,
  Clock,
  DeliveryClient,
  DispatchOptions,
  DispatchReport,
  NotifierConfig,
  WebhookEvent,
} from "./types.ts";
import { matchChannels } from "./router.ts";

export interface NotificationService {
  dispatch(event: WebhookEvent, options?: DispatchOptions): Promise<DispatchReport>;
  getDeliveryCount(): number;
}

export interface CreateServiceOptions {
  config: NotifierConfig;
  client: DeliveryClient;
  clock?: Clock;
}

export function createNotificationService(
  options: CreateServiceOptions,
): NotificationService {
  const { config, client } = options;
  const clock: Clock = options.clock ?? { now: () => new Date() };
  let deliveryCount = 0;

  return {
    async dispatch(
      event: WebhookEvent,
      dispatchOptions: DispatchOptions = {},
    ): Promise<DispatchReport> {
      const evaluatedAt = clock.now().toISOString();
      const dryRun = Boolean(dispatchOptions.dryRun);
      const targets: ChannelConfig[] = matchChannels(config.channels, event);
      const outcomes: ChannelOutcome[] = [];

      for (const channel of targets) {
        try {
          await client.send(channel, event);
          deliveryCount += 1;
          outcomes.push({ channelId: channel.id, status: "sent" });
        } catch (err) {
          outcomes.push({
            channelId: channel.id,
            status: "failed",
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }

      return {
        eventId: event.id,
        dryRun,
        evaluatedAt,
        outcomes,
      };
    },

    getDeliveryCount(): number {
      return deliveryCount;
    },
  };
}
