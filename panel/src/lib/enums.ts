import { useLingui } from "@lingui/react/macro"

import type {
  AppPlatform,
  BroadcastDeliveryState,
  BroadcastPauseReason,
  BroadcastSkipReason,
  TriggeredSkipReason,
  BroadcastState,
  ChannelKind,
  ConsentEventKind,
  ConversationStatus,
  FeedbackProgress,
  IdeaStage,
  InboxMode,
  Priority,
  Role,
  SubscriptionSource,
  SubscriptionState,
  UnsubscribeReason,
  WebhookDeliveryState,
  MessagePreview,
  Weekday,
} from "@/lib/api"

export const STATUSES: ConversationStatus[] = ["open", "pending", "snoozed", "closed"]
export const PRIORITIES: Priority[] = ["urgent", "high", "normal", "low"]
export const ROLES: Role[] = ["owner", "admin", "agent"]
export const WEEKDAYS: Weekday[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]
export const IDEA_STAGES: IdeaStage[] = ["ideas", "planned", "in_progress", "shipped", "closed"]
export const PLATFORMS: AppPlatform[] = ["ios", "android"]
export const DELIVERY_STATES: WebhookDeliveryState[] = ["pending", "succeeded", "failed"]
export const SUBSCRIPTION_STATES: SubscriptionState[] = ["subscribed", "pending", "unsubscribed"]
export const BROADCAST_DELIVERY_STATES: BroadcastDeliveryState[] = [
  "queued",
  "sent",
  "failed",
  "bounced",
  "complained",
  "skipped",
]

export function useEnumText() {
  const { t } = useLingui()
  const status: Record<ConversationStatus, string> = {
    open: t`Open`,
    pending: t`Pending`,
    snoozed: t`Snoozed`,
    closed: t`Closed`,
  }
  const resolved = t`Resolved`
  return {
    status,
    statusOf: (state: ConversationStatus, kind?: string) =>
      state === "closed" && kind === "feedback" ? resolved : status[state],
    priority: { urgent: t`Urgent`, high: t`High`, normal: t`Normal`, low: t`Low` } satisfies Record<Priority, string>,
    role: { owner: t`Owner`, admin: t`Admin`, agent: t`Agent` } satisfies Record<Role, string>,
    channel: { email: t`E-mail`, chat: t`Web chat`, app: t`Mobile app`, api: t`API` } satisfies Record<
      ChannelKind,
      string
    >,
    mode: { live: t`Live`, async: t`Async` } satisfies Record<InboxMode, string>,
    progress: {
      planned: t`Planned`,
      in_progress: t`In progress`,
      done: t({ message: "Done", context: "feedback progress" }),
      wont_do: t`Won't do`,
    } satisfies Record<FeedbackProgress, string>,
    stage: {
      ideas: t`Ideas`,
      planned: t`Planned`,
      in_progress: t`In progress`,
      shipped: t`Shipped`,
      closed: t`Closed`,
    } satisfies Record<IdeaStage, string>,
    platform: { ios: "iOS", android: "Android" } satisfies Record<AppPlatform, string>,
    delivery: { pending: t`Pending`, succeeded: t`Succeeded`, failed: t`Failed` } satisfies Record<
      WebhookDeliveryState,
      string
    >,
    subscription: {
      pending: t`Waiting for confirmation`,
      subscribed: t`Subscribed`,
      unsubscribed: t`Unsubscribed`,
    } satisfies Record<SubscriptionState, string>,
    subscriptionSource: {
      form: t`Subscribe form`,
      identity: t`Signed-in user`,
      api: t`API`,
      member: t`Added by the team`,
      import: t`Import`,
      preferences: t`Preference page`,
    } satisfies Record<SubscriptionSource, string>,
    unsubscribeReason: {
      link: t`Unsubscribe link`,
      one_click: t`One-click unsubscribe in their mail app`,
      preferences: t`Preference page`,
      client: t`From your site or app`,
      member: t`By the team`,
      api: t`Through the API`,
      complaint: t`Reported a mail as spam`,
      erasure: t`The contact was deleted`,
    } satisfies Record<UnsubscribeReason, string>,
    consentEvent: {
      requested: t`Asked to subscribe`,
      confirmation_sent: t`Confirmation mail sent`,
      confirmed: t`Confirmed`,
      subscribed: t({ message: "Subscribed", context: "consent event" }),
      unsubscribed: t`Unsubscribed`,
      complained: t`Reported a mail as spam`,
    } satisfies Record<ConsentEventKind, string>,
    consentSource: {
      form: t`Subscribe form`,
      identity: t`Signed-in user on your site or app`,
      api: t`Through the API`,
      member: t`By the team`,
      import: t`Import`,
      preferences: t`Preference page`,
      link: t`Link in a mail`,
      one_click: t`One-click unsubscribe in their mail app`,
      client: t`From your site or app`,
      complaint: t`Spam report`,
      mail: t`Mail from Yuva`,
    } as Record<string, string | undefined>,
    broadcastState: {
      draft: t`Draft`,
      scheduled: t`Scheduled`,
      preparing: t`Preparing`,
      sending: t`Sending`,
      active: t`Active`,
      paused: t`Paused`,
      sent: t({ message: "Sent", context: "broadcast state" }),
      cancelled: t`Cancelled`,
      failed: t`Failed`,
    } satisfies Record<BroadcastState, string>,
    pauseReason: {
      member: t`Paused by your team.`,
      bounce_rate: t`Paused on its own: 5% or more of the mails sent bounced. Check the list for old or mistyped addresses before you resume.`,
      complaint_rate: t`Paused on its own: 0.3% or more of the recipients reported the mail as spam, the most mail providers accept. Make sure everyone on the lists asked for this mail before you resume.`,
      sender_error: t`Paused on its own: the SMTP server refused the account, its encryption or too many mails in a row. Check the channel's broadcast account, then resume.`,
      workspace_suspended: t`Paused because the workspace may not send broadcasts for now.`,
      operator: t`Paused by the server's operator.`,
      ses_tenant: t`Paused because Amazon SES paused this inbox's tenant, or the channel lost its tenant isolation. Resume it once the server's operator has fixed that.`,
      audience_rules: t`Paused on its own: a rule about clicks uses an earlier broadcast that was deleted or finished more than 400 days ago, so nobody knows anymore who clicked in it.`,
    } satisfies Record<BroadcastPauseReason, string>,
    deliveryState: {
      queued: t`Queued`,
      sent: t({ message: "Sent", context: "delivery state" }),
      failed: t`Failed`,
      bounced: t`Bounced`,
      complained: t`Reported as spam`,
      skipped: t`Skipped`,
    } satisfies Record<BroadcastDeliveryState, string>,
    skipReason: {
      suppressed: t`The address bounced or complained`,
      opted_out: t`Objected to all mail`,
      unsubscribed: t`Unsubscribed before it went out`,
      cancelled: t`The broadcast was cancelled`,
      stopped: t`Stopped this inbox’s mail of this kind`,
    } satisfies Record<BroadcastSkipReason, string>,
    triggeredSkip: {
      no_address: t`No e-mail address`,
      blocked: t`Blocked contact`,
      suppressed: t`The address bounced or complained`,
      opted_out: t`Objected to all mail`,
      stopped: t`Stopped this inbox’s mail of this kind`,
      not_subscribed: t`Not subscribed to the lists`,
      not_matching: t`Left out by a condition or language`,
      late: t`Due too long before it could be sent`,
      removed: t`Taken off the waiting list`,
    } satisfies Record<TriggeredSkipReason, string>,
    weekday: {
      mon: t`Monday`,
      tue: t`Tuesday`,
      wed: t`Wednesday`,
      thu: t`Thursday`,
      fri: t`Friday`,
      sat: t`Saturday`,
      sun: t`Sunday`,
    } satisfies Record<Weekday, string>,
  }
}

export function usePreviewText() {
  const { t } = useLingui()
  return (m: MessagePreview | undefined) => (m?.redacted ? t`Message removed` : (m?.text ?? ""))
}
