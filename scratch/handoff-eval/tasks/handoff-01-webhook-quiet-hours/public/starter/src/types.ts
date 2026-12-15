export type Severity = "info" | "warning" | "critical";

export interface QuietHoursWindow {
  /** 24-hour HH:MM format, inclusive start (e.g. "22:00") */
  start: string;
  /** 24-hour HH:MM format, exclusive end (e.g. "08:00") */
  end: string;
  /** IANA timezone identifier (e.g. "Asia/Shanghai", "UTC") */
  timezone: string;
  /** Optional event tags that bypass quiet hours */
  bypassTags?: string[];
}

export interface ChannelConfig {
  id: string;
  type: "feishu" | "slack" | "email";
  target: string;
  enabled: boolean;
  /** Event types this channel subscribes to (e.g. ["deploy", "incident"]) or ["*"] */
  events: string[];
  /**
   * Optional per-channel quiet hours override:
   * - undefined: inherit global config.quietHours
   * - null: explicitly disable quiet hours for this channel
   * - QuietHoursWindow: use this channel-specific window instead of global
   */
  quietHours?: QuietHoursWindow | null;
}

export interface NotifierConfig {
  channels: ChannelConfig[];
  /** Optional global default quiet hours */
  quietHours?: QuietHoursWindow;
}

export interface WebhookEvent {
  id: string;
  type: string;
  severity: Severity;
  title: string;
  body: string;
  tags?: string[];
}

export interface DispatchOptions {
  /** If true, evaluate routing & policies without sending any external notification or recording side effects */
  dryRun?: boolean;
}

export type ChannelOutcomeStatus =
  | "sent"
  | "would_send"
  | "suppressed"
  | "failed";

export interface ChannelOutcome {
  channelId: string;
  status: ChannelOutcomeStatus;
  error?: string;
}

export interface DispatchReport {
  eventId: string;
  dryRun: boolean;
  evaluatedAt: string;
  outcomes: ChannelOutcome[];
}

export interface DeliveryClient {
  send(channel: ChannelConfig, event: WebhookEvent): Promise<void>;
}

export interface Clock {
  now(): Date;
}
