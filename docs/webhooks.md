# Webhooks

Yuva sends your backend a signed HTTP request when something happens, so you can send pushes, sync
contacts or automate. Requests follow [Standard Webhooks](https://www.standardwebhooks.com).

## Add an endpoint

In the panel: Settings → Webhooks. Or with an API key that holds `webhooks:manage`:

```sh
curl -X POST https://support.example.com/v1/webhooks \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"url": "https://api.example.com/yuva/webhook", "events": ["message.created"]}'
```

Save the signing secret (`whsec_…`) from the answer; it is shown once.

## Verify the signature

Check every request on its **raw** body, before parsing. In Go:

```go
import "github.com/productdevbook/yuva/sdk/go/webhook"

err := webhook.Verify(os.Getenv("YUVA_WEBHOOK_SECRET"), r.Header, body, 5*time.Minute)
```

Any Standard Webhooks library works too.

## Answer quickly

Answer `2xx` within 10 seconds. Failures are retried for about 24 hours. A delivery can arrive twice
or out of order: skip a `webhook-id` you have handled and order by `timestamp`.

## Reference

### Events

| Type | When | `data` |
|---|---|---|
| `conversation.created` | A conversation started, feedback included | `conversation`, `contact` |
| `conversation.updated` | Status, assignee, priority, labels, subject or spam flag changed, it moved, or the visitor wrote from another page (`latest_page`) | `conversation`, `contact` |
| `conversation.rated` | The contact rated it (`conversation.rating`) | `conversation`, `contact` |
| `conversation.trashed`, `conversation.restored` | A conversation was moved to the [Trash](headless.md#deleting-conversations) or brought back | `conversation`, `contact` |
| `conversation.deleted` | The Trash deleted it for good, 30 days after it was trashed | `conversation` with only `id`, `inbox_id`, `contact_id` |
| `message.created` | A message from or to the contact; notes if enabled | `message`, `conversation`, `contact` |
| `message.redacted` | A member or API key [removed a message's content](headless.md#removing-a-message); notes if enabled | `message`, `conversation`, `contact`; the message has `redacted_at` and `redacted_by`, an empty `body` and no `html` or attachments. Delete your copy. |
| `message.failed` | An outgoing e-mail was not delivered: refused by the mail server or out of attempts (`reason: smtp`), or bounced (`reason: bounce`). Automatic mail included, forwards if notes are enabled. Attempts that will be repeated send nothing; a message sent again that fails again sends it again | `conversation_id`, `message_id`, `reason`, `error`, `message` |
| `feedback.created` | Feedback from an app, `POST /v1/feedback` or a [help article](help-center.md#comments-after-no) after No; app feedback may carry `feedback.score`, 1 to 5, and feedback about an article carries `feedback.article` (`id`, `number`, `title`, `locale`, `url`) | `message`, `conversation`, `contact` |
| `contact.updated` | A contact changed | `contact` |
| `contact.deleted` | A contact was deleted, or merged (`merged_into_id`) | `contact` |
| `draft.created`, `draft.updated`, `draft.deleted` | A [draft](headless.md#a-bot-that-answers-with-drafts) changed; sending it emits `message.created` | `message`, `conversation`, `contact` |
| `discussion.created` | A [discussion](documentation-pages.md) thread was started, also while it waits for a member (`state: pending`) | `discussion` |
| `discussion.post_created` | A reply was written in a thread, also while it waits for a member | `discussion`, `post` |
| `discussion.answered` | A reply was accepted as the answer | `discussion`, `post` |
| `discussion.updated` | A thread or post was approved, hidden, marked spam, edited, deleted, locked or unlocked, or the answer was cleared | `discussion`, and `post` when a post changed |
| `subscription.created` | Someone subscribed to a [list](lists.md) of the endpoint's inbox, in any state (`pending` while waiting for confirmation) | `subscription`, `list`, `contact` |
| `subscription.updated` | A subscription was confirmed, unsubscribed (with `unsubscribe_reason`) or subscribed again | `subscription`, `list`, `contact`, `previous_state` |
| `analytics.alert` | A website of [Analytics](analytics.md) raised an [alert](analytics-support.md#alerts): spike, drop, goal drop, support load or new referrer | `alert`, `property` |
| `broadcast.updated` | A [broadcast](broadcasts.md) changed state: scheduled, sending, paused, sent, cancelled, failed or back to draft, or its pace changed | `broadcast`, `previous_state` |
| `status.component.updated` | A [status page](status-pages.md) component was created, changed or got a new state | `component`, `page`, `previous_state` |
| `status.incident.created`, `status.incident.updated`, `status.incident.resolved` | A published incident or maintenance was published, changed, or resolved or completed | `incident`, `page`, `change`, `update` |
| `status.monitor.down`, `status.monitor.up` | A monitor failed or recovered | `monitor`, `page`, `incident_id` |
| `help.article.published`, `help.article.unpublished`, `help.article.deleted` | A [help center](help-center.md) article translation was published, unpublished, or deleted (a whole article when `locale` is absent). A published article that becomes [internal](help-center.md#internal-articles) sends `unpublished` for each translation, and `published` when it is public again | `center_id`, `article_id`, `number`, `visibility` (`public` or `internal`), `locale`, `title` and `url` when published; an internal article has no `title` or `url` |
| `changelog.entry.published`, `changelog.entry.unpublished`, `changelog.entry.deleted` | A [What's new](whats-new.md) entry was published (also on schedule, or when a published translation was replaced), unpublished, or a published entry deleted | `changelog` (`id`, `name`, `url`), `entry` (`id`, `number`, `labels`, `published_at`, `translations` with `locale`, `title`, `url`) |
| `discussion.stage_changed` | A [roadmap](roadmap-board.md) idea was moved to another stage | `discussion`, `from`, `to`, `linked` (feedback linked to the idea) |
| `conversation.sla_warning`, `conversation.sla_breached` | A target of an [SLA policy](sla.md#7-warnings-and-breaches) is due soon, or was breached; once per target | `target`, `due_at`, `conversation`, `contact` |
| `conversation.ai_handed_over` | The [AI agent](ai-agent.md) passed a conversation to the team, after `conversation.updated`. Sent only to endpoints that list it | `conversation`, `reason`, `message_id` (the customer's message that waits; absent when none does) |
| `team.created`, `team.updated`, `team.deleted` | A team was created, changed (name, description, members, inboxes) or deleted; see [Teams](headless.md#teams) | the team (`id`, `name`, `description`, `member_ids`, `inbox_ids`), and `removed_member_ids` on `team.updated` |
| `automation.triggered` | An [automation rule](automation.md#8-webhook-action)'s `send_webhook` action ran. Sent only to the endpoint the action names; it cannot be listed in `events` | `rule` (`id`, `name`), `trigger`, `conversation`, `contact` |

Every body has `type`, `timestamp` (when it happened), `workspace_id`, `inbox_id` (not on contact
events) and `data`. `data.contact.online` is `false` when the contact has no live connection: the
moment for a [push](mobile.md#4-push-notifications). Full schemas are in the `webhooks` section of
[openapi.yaml](../openapi/openapi.yaml).

The `conversation` in these events carries `fields`, the [custom field](custom-fields.md) values by key (`{}` when none is set).

Team events have no `inbox_id`. An endpoint limited to an inbox receives the events of teams granted that inbox, with only that inbox in `inbox_ids`; a workspace-wide endpoint receives all.

### Endpoint fields

| Field | Meaning |
|---|---|
| `url` | Public `http` or `https`. Private and reserved addresses are refused unless `YUVA_WEBHOOK_ALLOW_PRIVATE` is set ([Configuration](configuration.md#webhooks)). |
| `events` | Event types to send. |
| `inbox_id` | Only this inbox; without it, the whole workspace. |
| `include_notes` | Also send members' notes and forwards. Off by default. |

### Signature

| Header | Meaning |
|---|---|
| `webhook-id` | Same on every retry. |
| `webhook-timestamp` | Unix seconds. Refuse values a few minutes off. |
| `webhook-signature` | `v1,` + `base64(HMAC-SHA256(key, "<id>.<timestamp>.<raw body>"))`, `key` being the base64-decoded secret after `whsec_`. Two, space-separated, during a rotation. |

### Delivery

| Rule | Detail |
|---|---|
| Retries | After 5 s, 1 min, 5 min, 30 min, 1 h, 2 h, 4 h, 8 h, 9 h, plus up to 10%. Redirects count as failures. |
| Disabled | After 24 hours of failures, or a `410 Gone`. Owners and admins get one e-mail with the reason and a link, if the server sends mail, and the audit log records `webhook.disabled`. Enable it again in the panel. |
| Rotate secret | `POST /v1/webhooks/{webhookId}/secret`; the old one keeps signing for 24 hours. |
| Log | Last 100 attempts: `GET /v1/webhooks/{webhookId}/deliveries`, `GET /v1/webhooks/{webhookId}/attempts`. |
| Redeliver | `POST /v1/webhooks/{webhookId}/deliveries/{deliveryId}/redeliver`. |
