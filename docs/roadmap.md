# Roadmap

Each milestone is a GitHub issue. A milestone is done when every acceptance item is shown working
on a running instance, not when the code exists.

## M0 — Foundation

Status: done.

- `api/` Go module, `web/` panel, `edge/`, `sdk/js`, `sdk/go` skeletons with their check commands.
- `openapi/openapi.yaml` with health and version, linted; generated strict server.
- Goose migrations, sqlc, River set up; `deploy/compose.yaml` starts Postgres and the server.
- CI: every check command runs on pull requests.

Accept: `docker compose up` serves `/healthz` and an empty panel; CI is green.

## M1 — Core model and panel sign-in

Status: done.

- Workspaces, members, roles, per-inbox access; sign-in with e-mailed code and passkeys.
- Inboxes and channels (settings only), contacts, conversations, messages, notes, events,
  attachments in object storage.
- Workspace API keys; `/v1` endpoints for all of the above; usage counters.

Accept: through the API alone, create an inbox, a contact and a conversation, add messages and a
note, assign and close it.

## M2 — Agent panel

Status: done.

- Conversation list with filters and search, thread view, composer (reply/note, canned replies,
  attachments), contact sidebar, assignment, status, labels.
- Settings screens for M1 objects. Realtime updates over WebSocket. Turkish and English.

Accept: two members answer and hand over a conversation in the panel and see each other's changes
live.

## M3 — E-mail channel

Status: done.

- `/ingress/email`, the Cloudflare Email Worker in `edge/`, threading, quote stripping, HTML
  sanitizing, attachments, raw message storage.
- Outbound SMTP, thread headers, loop protection, SES bounce/complaint ingress.

Accept: a mail to the support address opens a conversation, the panel reply arrives in the
sender's mailbox in the same thread, their reply joins the conversation, an auto-reply does not
loop.

## M4 — Web widget: live chat and embedded threads

Status: done.

- `/client/v1`, contact sessions, identity tokens, anonymous visitors, allowed origins.
- `<yuva-chat>` launcher and embedded layouts, presence, typing, read receipts, business hours,
  `live`/`async` modes, e-mail continuity.
- `sdk/go`: identity token signing.

Accept: on a test page an anonymous visitor chats live with a member; a signed-in user of a host
app sees their earlier conversations; after leaving, the visitor gets the reply by e-mail.

## M5 — Mobile SDKs, feedback and webhooks

Status: done.

- `sdk/swift` and `sdk/kotlin`: client, conversation list, thread, composer, feedback form.
- Feedback kind and metadata; `api` channel for server-side forms.
- Standard Webhooks delivery with retries and a delivery log; contact deletion by external id.
- `sdk/go`: webhook verification.

Accept: in a sample iOS and Android app a user sends feedback, a member answers in the panel, the
host backend receives the webhook and the app shows the reply.

## M6 — Member notifications

Status: done.

- PWA install, Web Push, per-member notification preferences, e-mail fallback.

Accept: a new conversation in a `live` inbox notifies a member's phone within seconds.

## M6.1 — Satisfaction ratings

Status: done; every Accept item verified on 2026-10-23 at `bafdcc9` (#126). Decisions in `architecture.md` › Satisfaction ratings.

- An inbox setting; contacts rate a closed conversation `good` or `bad` with an optional comment,
  once per close, in the widget, the mobile SDKs and through two links in an e-mail.
- The rating in the panel thread and on the conversation, a `conversation.rated` webhook, ratings
  per inbox in the team stats.

Accept: a widget visitor and an e-mail contact each rate a closed conversation; the panel shows
both, the host backend receives `conversation.rated`, and a second rating of the same close is
refused.

## M7 — First internal rollout

Status: in progress.

- Our own instance; an existing in-app feedback form moved from e-mail to Yuva; e-mail channels for the products
  that already receive support mail.

Accept: one week of real support handled only in Yuva.

## M8 — First public release (0.0.1)

Status: done in `v0.0.1`.

- Docker image, install guide, configuration reference, upgrade notes, backup guide.
- Security review of authentication, client sessions, ingress and attachment handling.

Accept: a fresh install from the guide works on a clean host.

## M9 — Headless and MCP (0.0.4)

Status: done in `v0.0.4`; plan in issue #17, decisions in `architecture.md` › Headless access and
› OAuth and MCP. Checked on a public server with claude.ai, Claude Code and Codex.

- Scoped API keys, bot authors, drafts, an event feed, idempotency keys, a published headless JS
  client and an API-only mode.
- An MCP server at `/mcp` with OAuth for members, tools, resources and prompts over the existing
  `/v1` access rules; replies from assistants are drafts unless the workspace allows sending.
  Yuva supplies no model itself; a workspace may connect its own Claude or OpenAI key for the AI agent
  (M55), and nothing else in Yuva runs a model.

Accept: Claude Code and claude.ai triage an inbox and draft replies a member sends from the panel;
a prompt-injection e-mail sends nothing; a headless chat works with the panel turned off.

## M11 — Feedback and questions on documentation pages

Status: done in `v0.0.7`; questions and published answers were replaced by discussions in M12. Plan in
issue #23, decisions in `architecture.md` › Documentation pages.

- `<yuva-page-feedback>` (was this page helpful, then optional text and e-mail) and
  `<yuva-page-questions>` (published answers and a question form) for any documentation site,
  on an existing chat channel; guides for Nuxt Content and Fumadocs.
- Per-page rating counters, page feedback as feedback conversations, questions as `question`
  conversations, answers members publish to the page.
- A Docs view in the panel: pages by rating, their feedback, questions and published answers.

Accept: on a Nuxt Content and a Fumadocs site, a visitor rates a page, sends feedback and asks a
question; the panel shows the counts and both conversations; a member answers the question and
publishes it, and the answer appears on that page without the visitor's name or address; an
element on an origin the channel does not allow is refused.

## M12 — Discussions on documentation pages and reader accounts

Status: done in `v0.0.7`; plan in issue #24, decisions in `architecture.md` › Discussions (M12).

- Public discussions under each documentation page, like GitHub Discussions: threads, replies,
  votes, accepted answers, followers, moderation. They replace page questions and published answers.
- Server-wide reader accounts (e-mail code or passkey), connected to documentation sites through a
  popup; identity tokens keep working for host apps with their own login.
- A reader account page: my discussions, followed threads, notifications, e-mail settings.
- `<yuva-discussions>` for any site, Nuxt and React wrappers, and a shadcn registry for React sites.
- A Discussions view and moderation queue in the team panel.

Accept: on demo-nuxt.useyuva.com a reader signs in with an e-mail code, starts a discussion and
waits for approval; a member approves it and answers; the reader is e-mailed, sees the answer on
the page and in their account, and marks it accepted; a second reader replies and votes; a React
site installs the shadcn components and shows the same thread; nothing private of another
workspace or another reader is visible.

## M13 — Broadcasts and e-mail designs

Status: M13.1–M13.5 done in `v0.0.9` and deployed on 2026-10-12 (#26–#30); M13.6 (#91) and M13.7 (#92)
done in `v0.0.18`, verified on 2026-10-19; M13.8 and M13.9 (#203) released in `v0.3.0`; M13.10
(#209) released in `v0.4.0`, verified on 2026-10-28 in the panel and Mailpit; spec `docs/specs/conversation-designs.md`. Umbrella issue #25, decisions in `architecture.md` › Broadcasts and e-mail designs (M13).

- **M13.1 Lists and subscribing:** mailing lists with recorded consent and double opt-in,
  `<yuva-subscribe>` (HTML, React, Nuxt, shadcn), unsubscribe and preference pages with one-click, an API
  for host backends, consent export.
- **M13.2 Designs:** the design document, the server renderer to responsive HTML and text, images, the
  block designer in the panel, six starter templates in `templates/email/`.
- **M13.3 Sending:** broadcasts to lists narrowed by attributes, review, test sends, scheduling, pause and
  cancel, sending through an inbox's e-mail channel (optionally its own SMTP account), bounces,
  complaints and suppression, replies as conversations, reports, daily caps and the approval gate for
  hosted servers.
- **M13.4 Import and deliverability:** CSV import with attestation and progress; SPF, DKIM and DMARC
  check by probe; optional DKIM signing by Yuva.
- **M13.5 Reach:** the template gallery on the website with "Use this template", MCP tools and prompts,
  subscriptions in the mobile SDKs, the İYS export.
- **M13.6 Pace:** a broadcast's own pace, at most so many mails an hour, a day and in 30 days, spread
  evenly below the channel's rate and the workspace's daily limit; set in the composer, changed while it
  runs, checked by the review (at most 365 days), in the API and MCP.
- **M13.7 SES tenants:** on a shared Amazon SES account each inbox sends in its own SES tenant, created
  and watched by the server with an operator's IAM key limited to its tenants; support replies and
  broadcasts carry `X-SES-TENANT`; a channel's own tenant for self-hosters without keys; pauses shown
  on the inbox and its channels and acted on by its broadcasts; the operator's `inbox ses-tenant`
  commands, with the back-fill.
- **M13.8 Sending hours:** an IANA time zone per broadcast (from the inbox), an optional daily
  send window in it that sending waits for and resumes in the next day, scheduling by local time
  with daylight-saving changes handled, the pace's day measured by the window; zones shown as
  "Istanbul (GMT+3)" in the composer, the review and the broadcast page; API and MCP.
  Accept: a broadcast with 05:00–12:00 Europe/Berlin and `per_day: 100` sends nothing outside the
  window and at most 100 per local day across a clock change with two pods; scheduling 09:00
  Europe/Istanbul stores 06:00 UTC; the panel shows the time in the broadcast's zone, UTC and the
  member's own zone.
- **M13.9 Languages:** one design with a version per language (texts, preheader, direction; layout,
  images and links shared), subjects per version on the broadcast, each contact sent their version
  (exact tag, shorter tag, the same language in another region, fallback), the audience, review, test
  sends and the report per language, multilingual gallery templates, the MCP design tools by `locale`.
  Accept: one broadcast to contacts in pt, es-MX, fr, tr and none sends Portuguese, Spanish,
  Turkish and the English fallback with one design; the report shows each language and the whole;
  clicks count per version and per URL.
- **M13.10 Designs in conversations:** a `message` block that holds the text a member writes;
  designs offered in conversations; a reply, the first message of `start_conversation` and new mail
  sent with a design in the contact's language, body and signature inside it, the text part the
  same mail as text, threading unchanged; footers for replies (identity only) and outreach
  (identity and one-click unsubscribe), outreach limited and refused to people who objected; the
  composer's design picker and preview; API and MCP.
  Accept: a reply with a design to a contact in `es-MX` sends the Spanish version through the
  conversation's channel, Mailpit shows the body inside the design in HTML and text, and the
  contact's answer threads into the same conversation; a first message with a design carries
  one-click unsubscribe and is refused to an address that unsubscribed from broadcasts; the
  designer, the composer and the as-sent view match the preview in WebKit and Chromium at desktop,
  phone and dark.

Accept: a visitor subscribes through `<yuva-subscribe>` and confirms; a member designs a newsletter from a
gallery template, sends a test and schedules it to the list; the deliverability check on one of our own
sending domains behind the edge shows SPF, DKIM and DMARC passing with the list headers signed, and its
WebKit and Chromium renders match the preview, in light and dark; one recipient replies and the reply is a conversation in the inbox;
an out-of-office reply is not; another unsubscribes with one click and gets no further broadcast; a bounce
suppresses the address and a complaint unsubscribes it; a hosted workspace cannot send before approval;
another workspace sees none of it.
A broadcast with a pace of 60 an hour sends one mail a minute to Mailpit, shows when its next mail goes
out, and goes on at the channel's rate within five minutes of removing the pace.
With the server's SES keys set, two inboxes sending through the server's SES account from one domain
get a tenant each, holding the domain and the configuration set; a reply and a broadcast to the SES
success simulator count under their inbox's tenant in CloudWatch; pausing one inbox's tenant in SES
pauses its running broadcast within five minutes, blocks resuming and shows on the inbox and its
channels, while the other inbox's broadcast finishes; `inbox ses-tenant reinstate` lets mail go again;
the IAM key cannot read a tenant outside its prefix; deleting the workspace deletes its tenants.

## M14 — Move to Yuva

Status: done in `v0.0.9` and deployed on 2026-10-12 (all four steps, #31–#34); umbrella issue #35, decisions in
`architecture.md` › Moving to Yuva (M14).

- **M14.1 IMAP with presets:** every mailbox over IMAP with app passwords (Gmail, Google Workspace,
  Yandex, iCloud, Zoho, Yahoo, Fastmail, GMX, any server), detection from the address and MX, a
  connection tester with precise errors, the read-only guard and its tests, scan and dry run,
  resumable copy with live progress, catch-up sync, forwarding addresses, delivery verification,
  finish with credential deletion, the wizard and list in the panel, guides in en, tr and de, MCP
  tools and the `move_to_yuva` prompt.
- **M14.2 Microsoft over IMAP:** "Sign in with Microsoft" for Outlook.com and Microsoft 365, only to
  obtain an IMAP XOAUTH2 token (`IMAP.AccessAsUser.All`); the same read-only IMAP client.
- **M14.3 Export files:** Google Takeout, mbox, .eml and Maildir archives with resumable upload; the
  fast way for very large Gmail mailboxes, followed by IMAP for newer mail and the cutover.
- **M14.4 Help desks:** Zendesk and Help Scout.

Accept: an owner moves a mailbox with an app password through the wizard; the dry run matches the
mailbox; killing the server mid-copy loses and duplicates nothing; the inbox shows the threads with
original dates, members as authors and labels, nothing unread and no notification, webhook or push;
mail arriving during the switch is stored once and notifies; the forwarding is verified by a probe;
finishing deletes the credentials; the source mailbox is byte-identical (UIDs, flags, modseq) before
and after, on the Dovecot fixture; the wizard and the guides tell people where each provider keeps
its IMAP settings and app passwords. A Takeout file imports the same way, and the help-desk imports
pass against recorded API answers; no check needs a real provider account. An assistant runs the
whole flow through MCP without ever handling a password.

## M15 — Analytics

Status: done in `v0.0.11`; umbrella issue #42, decisions in `architecture.md` › Analytics
(M15). Ships in six steps; M15.1 first, then M15.2, M15.3 and M15.5 in parallel, then M15.4 (after M15.2; its broadcast part
after M13.3) and M15.6 (after M15.2 and M15.3).

- **M15.1 Count the web:** properties, the cookieless collect endpoint with daily salts and shortened
  addresses, GeoIP, bot filtering, partitions and rollups, the ~1 KB script and `useyuva/analytics` with
  React and Nuxt helpers, overview, realtime, pages, sources, locations and devices with filters and
  comparisons, consent mode, usage and limits, the privacy guide.
- **M15.2 Events, goals, funnels:** custom and built-in events, props, revenue, goals, funnels, segments,
  annotations.
- **M15.3 Apps and servers:** Swift `YuvaAnalytics` and Kotlin `yuva-analytics` with offline queues and
  store privacy answers, server-side events and the Go helper.
- **M15.4 Support, alerts, reports, MCP:** support load per page next to traffic, docs ratings and
  discussions with views, broadcast campaigns to visits, alerts, insights, e-mail reports, MCP tools.
- **M15.5 Sharing and export:** read-only share links with password, expiry and embedding; CSV and
  NDJSON exports.
- **M15.6 Consent features:** a stored id and identified users only with consent: returning visitors,
  retention, cross-day funnels, a contact's recent visits.

Accept: a demo site with the script and the Swift and Kotlin samples report pageviews, screens and a
revenue goal that appear in Realtime and, the next day, from rollups with the same numbers; the
browser holds no cookie or storage entry and Postgres holds no IP address; GPC stops collection; a
children's property keeps country only; the Support report ranks pages by conversations per 1,000 views
without joining any visitor to a contact; Claude Code answers a traffic question through the MCP tools;
a share link shows only its views; after consent and identify a contact's page lists their visits and
without consent it never does; another workspace sees none of it; the load test meets the targets at
10M events a month.

## M16 — API monitoring

Status: withdrawn; #63 closed as not planned and its pull request #72 closed unmerged.

## M17 — Home and one setup

Status: done in `v0.0.15`; every Accept item verified on 2026-10-23 at `6de390b` after the Home fix (#127, #162); issue #74, decisions in `architecture.md` › Panel (`web/`) › Home and setup (M17).

- `GET /v1/home` with inbox counts, visitors per property (today, last 30 minutes, seven days), the
  last broadcast and the setup checklist shared with `get_setup_state`.
- `/setup` as one hub of six cards with done states; the analytics and newsletter flows inside it.
- The inbox at `/conversations` for owners and admins; agents keep the inbox at `/`. (A Home page at `/` shipped here and was removed in M43; the panel opens on New.)

Accept: a new workspace's owner lands on New, sets up chat and analytics from `/setup` and sees both
turn done; `GET /v1/home` returns the inbox counts, each site's visitors and the last broadcast in one request;
an agent opens the inbox at `/` and never sees an inbox or property they may not see.

## M18 — Feedback on its own

Status: done in `v0.0.25`. API, panel, SDKs and progress verified on 2026-10-19 with the Swift and Kotlin samples against a server; the widget shows Resolved for a closed feedback (`5a73a1e`) and the SDK threads keep the resolved line when a progress is set (`2e344c1`). Issue #93, decisions in `architecture.md` › Feedback (M18).

- `kind` on `GET /v1/conversations/counts` and `GET /client/v1/conversations`; `can_rate` false for
  feedback.
- A Feedback section in the panel: Open and Resolved, category tabs with counts, triage rows, the
  conversation beside the list; Conversations without feedback; Resolve, Reopen, Reply and resolve.
- Swift and Kotlin: Messages and Feedback tabs, feedback states (Sent, Answered, Resolved), the
  resolved line in the thread, View feedback after sending. The widget calls a resolved feedback
  Resolved.
- Progress on feedback (Planned, In progress, Done, Won't do) set in the panel, shown to the contact
  in the list and the thread; the Swift and Kotlin views redrawn as a native messaging app.

Accept: in the Swift and Kotlin samples a user sends a bug report with a screenshot and finds it under
Feedback as Sent; a member finds it in the panel's Feedback section under Bug, not in Conversations,
answers it and the app shows Answered, then resolves it with Reply and resolve and the app shows
Resolved with no rating asked; the user writes again and it is open in the panel again; an agent sees
only feedback of inboxes they may see; a member sets In progress and then Done and the app shows each
in the row and as a line in the thread.

## M19 — Status pages

Status: done in `v0.0.25`; decisions in `architecture.md` › Status pages (M19). Built in this order, each its own
issue; each part is done when its Accept holds on a running instance.

### M19.1 — Pages, components and incidents

Status: done, issue #95; every Accept item verified on 2026-10-19 against a server built from `015570a`.

- Tables, `/v1/status-pages` with components, groups, incidents, maintenance and updates; scopes
  `status:read`, `status:manage`; stored events and webhook types; MCP tools.
- The public page rendered by the server: `/status/{slug}`, history, incident pages, Atom feed, badge,
  `GET /client/v1/status/{slug}`; en, tr, de; cache and rate limit.
- Panel: a Status section per inbox's page with components, incidents, maintenance, preview and
  publish.

Accept: an owner makes a page with two components, publishes it and opens `/status/{slug}` signed out;
an agent opens an incident that sets one component to `major_outage`, posts an update and resolves it,
and the page, the feed, the badge and the JSON follow each step; a scheduled maintenance starts and
completes on its own; an agent of another inbox sees neither the page nor its incidents in the panel or
the API.

### M19.2 — Heartbeats and pushed states

Status: done, issue #96; every Accept item verified on 2026-10-19 against a server built from `015570a`.

- `heartbeat` and `push` monitors with `/ingress/heartbeat/{token}` and `/ingress/status/{token}`
  (own JSON, Alertmanager, Grafana); thresholds, draft or published incidents on failure; member
  notifications; `status.monitor.down` and `.up`.

Accept: a heartbeat monitor whose beats stop sets its component to its failure state and opens a draft
incident after the grace; beats again bring it back; an Alertmanager firing body fails a push monitor
and its resolved body recovers it; a member who set a state by hand later than the monitor keeps it.

### M19.3 — Status in the widget, the apps and the inbox

Status: done, issue #97; widget, panel and API verified at `410afaf`, the Swift and Kotlin samples on 2026-10-19 at `b9d23c6`.

- `status` on the client inbox and `channel.updated`; the line in `<yuva-chat>`, Swift and Kotlin.
- Linking conversations to an incident, its list of conversations, "Reply to linked".

Accept: while an incident is published the widget and both sample apps show its line and it goes away
when it is resolved; a member links three conversations (e-mail, chat, app), replies once with "Reply
to linked" and each contact gets the reply on their own channel.

### M19.4 — E-mail subscribers

Status: done, issue #98; every Accept item verified on 2026-10-19 at `410afaf`; notice content follow-ups in #101.

- `mailing_lists.kind` `status` and its rules (no audiences, imports, public forms, İYS export or
  opt-out register); per-component choices.
- `/status/{slug}/subscribe` with double opt-in, limits and the sweep of unconfirmed contacts; `/s/` and
  `/m/` for status lists.
- Notices: `notify`, the 60-second hold, coalescing, the 15-minute gap and 10 an hour per page; sending
  through the inbox's channel with list headers; bounces, complaints and replies linked to the incident.
- Panel: e-mail subscribers setting, Subscribers tab, Notify subscribers with counts, notice lines and
  Undo. Guides in en, tr, de.

Accept: a simulator address subscribes from the page, confirms, gets a notice for a published incident
and its resolution and none for a draft or an update sent without notifying, and unsubscribes with one
click.

### M19.5 — Outside checks

Status: done, issue #99; every Accept item verified on 2026-10-19 at `e7939af`.

- `http` and `tcp` monitors with the outbound address rules, keyword, certificate expiry, response
  times in `status_checks` and their chart in the panel; hosted limits.

Accept: an `http` monitor on a URL that starts answering 500 fails after its threshold and recovers;
a monitor whose URL resolves to a private or metadata address is refused when saved and at check time;
the panel shows the response times of the last 24 hours.

### M19.6 — Own domains

Status: done, issue #100; verified on 2026-10-19 at `9290284`: behind Caddy on demand, and on useyuva.com with a Cloudflare custom hostname and certificate active.

- `custom_domain` with CNAME and TXT checks; `YUVA_STATUS_DOMAINS=ask` with `/status-domains/check` and
  the Caddy example in `deploy/`, and `cloudflare` with Cloudflare for SaaS custom hostnames.

Accept: a page on a verified domain answers at `/` behind Caddy with a certificate issued on demand, and
on a server behind Cloudflare with the custom hostname active; an unverified or removed domain gets 404
from the check and is not (or no longer) a custom hostname.

## M20 — Help center

Status: done in `v0.0.27`; decisions in `architecture.md` › Help center (M20).

- Help centers per inbox with collections and articles written in Markdown in the panel, drafts,
  revisions, publishing and translations per locale; scopes `help:read`, `help:write`,
  `help:publish`; owners and admins publish, agents write drafts, and the center setting
  `agents_may_publish` lets agents publish; events and webhook types; MCP tools that search and
  draft and never publish.
- Public help pages rendered by the server at `/help/{slug}` (or `YUVA_HELP_URL`) with search,
  collections, articles, "Was this helpful?", hreflang and a sitemap; en, tr, de words; cache and
  rate limits. Own domains are a later step, as are help-article imports from Zendesk and Help Scout.
- Postgres full-text search per language with prefix matching, shared by the pages, the widget, the
  panel and MCP.
- `/client/v1/channels/{key}/help*`: Home search and a Help app in `<yuva-chat>` with best matches for
  the page, collections, the article view and "Was this helpful?"; shadcn registry items.
- Article cards: members send an article in a conversation; chat and app show a card, e-mail a link.
- A Help report: top articles, helpful share, conversations started from an article, searches with no
  result.

Accept: an owner creates a help center for an inbox, a member writes an article in English with an
image, saves a draft and cannot publish it, an owner publishes it, then a Turkish translation is added
and published; signed out, `/help/{slug}/en/` and `/help/{slug}/tr/` show it with hreflang links, and
a search for a word in it and for the first letters of a word in it finds it in each language; an
unpublished article answers 404; with `agents_may_publish` on, an agent publishes; on a test page
`<yuva-chat>` shows Home search and the Help tile, finds the article, opens it, counts a "yes", and a
visitor who then writes from the article starts a conversation that the panel shows with the article
and that the report counts; a member sends the article in a chat conversation and in an e-mail
conversation, and the widget shows a card and the mail a link; a search with no result appears in the
report the next minute without the visitor's address or any id; Claude Code drafts an article through
MCP and cannot publish it; an agent of another inbox and another workspace see none of it in the
panel, the API or MCP; 31 searches in a minute from one address get `429`.

## M21 — Roadmap board

Status: done in `v0.0.27`; issue #104, decisions in `architecture.md` › Roadmap board (M21).

- One board per inbox, private or public. Ideas are discussions of kind `idea` in five stages (Ideas,
  Planned, In progress, Shipped, Closed), with votes, replies and follows from reader accounts or
  identity-token users, and suggestions moderated by default.
- Feedback linked to ideas, many to one. A stage change sets the linked feedback's progress (planned,
  in progress, done, won't do). "Reply to linked", shared with incidents, is offered when an idea ships.
- Scopes `roadmap:read`, `roadmap:write` and `roadmap:stage` (never implied). `discussion.stage_changed`
  as an event and webhook type. MCP tools that list ideas, link feedback and move a stage only with the
  named scope and a confirmed count.
- Panel: a Roadmap view with columns per stage and "Link to idea" on feedback. Widget: a Roadmap tile in
  Home for public boards. shadcn items on the discussion hooks.
- A public roadmap page rendered by the server at `/roadmap/{slug}`, with words in en, tr and de, cache
  and rate limits.

Accept: an owner creates a board for an inbox and makes it public. On a test page `<yuva-chat>` shows the
Roadmap tile, and an anonymous visitor can browse the stages but cannot vote. They sign in with a reader
account in the popup and suggest an idea, which waits for approval. A member approves it, and a second
reader with an identity token votes for it at once. In the panel a member links three feedback
conversations (two from the Swift and Kotlin samples, one page feedback) to the idea and moves it to
Planned. The confirmation names three feedback, and each app shows Planned in its row and thread within
a minute. A feedback whose progress a member set by hand afterwards keeps it until the next move. The
member moves the idea to Shipped and each linked feedback shows Done. "Reply to linked" sends one reply
that each contact gets on their own channel, and "Reply to linked" on an incident still works as before.
The followers' digest e-mail says the idea shipped. Signed out, `/roadmap/{slug}` shows the idea under
Shipped with its date, and a private board answers 404. Claude Code lists ideas and links a feedback
through MCP. Without the named `roadmap:stage` it cannot move a stage, and with it, it moves one only
with the confirmed count. A documentation page's discussion list and the Docs counts show no idea. An
agent of another inbox and another workspace see none of it in the panel, the API or MCP. A 201st
pending suggestion on one board gets `429`.

## M22 — What's new

Status: done in `v0.0.27`; issue #105, decisions in `architecture.md` › What's new (M22).

- A What's new feed per inbox. Entries in its own table, written in Markdown in the panel, with labels
  (New, Improved, Fixed), an optional image, drafts, scheduled publishing and translations per locale.
  Scopes `changelog:read`, `changelog:write` and `changelog:publish`. Owners and admins publish, or
  agents with `agents_may_publish`. Events and webhook types. MCP tools that draft and never publish.
- A What's new tile in the widget's Home with an unread count kept in the visitor's browser per channel.
  A launcher badge only with the channel setting `announce_updates`.
- Public pages rendered by the server at `/changelog/{slug}`, with an Atom feed per locale, hreflang,
  a sitemap, words in en, tr and de, cache and rate limits.
- "Mail this to subscribers": a broadcast draft from the entry on the product-update template for chosen
  lists, reviewed and sent by the unchanged broadcast flow.

Accept: an owner creates a What's new feed for an inbox. A member writes an entry in English labelled
Fixed, with an image, and cannot publish it. An owner schedules it five minutes ahead and it publishes on
time. A Turkish translation is added and published. Signed out, `/changelog/{slug}/en/` and `/tr/` show
it with hreflang links, both Atom feeds carry it, and a draft entry answers 404. On a test page
`<yuva-chat>` shows the What's new tile with 1 unread for an anonymous visitor, and no launcher badge.
After `announce_updates` is turned on, the launcher shows the badge. Opening the entry clears both, a
reload keeps them cleared, and a second browser still shows 1. Publishing another entry raises the count
in the open widget without a reload. An owner mails the entry to a list: a broadcast draft opens in the
composer from the product-update template with the entry's title, image and text. The review passes, a
test lands in Mailpit, and the broadcast is sent and unsubscribed from exactly as any broadcast. A status
list is not offered. Claude Code drafts an entry and a German translation through MCP and cannot publish
or schedule it. A key with the named `changelog:publish` publishes one. An agent of another inbox and
another workspace see none of it in the panel, the API or MCP. 121 page requests in a minute from one
address get `429`.

## M23 — MCP coverage

Status: released in `v0.0.32`; every Accept item verified on 2026-10-23 at `bafdcc9` (#128); issues #107, #108, #109,
decisions in `architecture.md` › MCP coverage (M23).

- Sender identity, e-mail channel and deliverability records, mailing lists, subscribers and CSV
  imports through MCP, with consent and attestation taken from the person and a confirmed count to
  start an import.
- E-mail images from a public URL or bytes, so a design gets the sender's logo.
- Designs and broadcast control (pause, resume, unschedule, cancel), members for assigning,
  contacts and their notes, starting a conversation, drafts waiting for review, labels and canned
  replies, discussion replies and answers, asking the operator to allow broadcasts, and creating status pages, help centers, changelogs, roadmap boards and
  funnels.
- Left out on purpose: credentials, access, webhooks, workspace settings, deletes, exports, passwords
  and every publish a milestone keeps for members.

Accept: Claude Code, connected as an owner to a fresh workspace, creates an inbox with an e-mail
channel, sets the sender identity from values the person typed, shows the DNS records, creates a
mailing list, imports a 3-row CSV with the attestation the person typed and starts it only with the
confirmed count, uploads a logo from a public URL into an `announcement` design, and drafts a
broadcast whose review has no `sender_identity_missing`. A URL on a private address is refused. An
agent sees none of the owner-only tools; a token without `lists:write` gets `insufficient_scope`
naming it. `start_conversation` with `send: true` leaves a draft while `bots_may_send` is off.

## M24 — Tidy for 0.1.0

Status: done on 2026-10-23; items Y-117 to Y-125 and Y-133 in `backlog.md` (Y-124 withdrawn).

- The roadmap, `architecture.md`, `CLAUDE.md` and the guides say what the code does today; nothing
  internal in the repository.
- Unused generated queries and an empty Go package removed; every string translated in every SDK.

Accept: every Status line names the version it shipped in or says what is left; a grep for internal
paths finds none; every check in the `CLAUDE.md` table passes.

## M25 — Acceptance for 0.1.0

Status: done on 2026-10-23; items Y-126 to Y-128, Y-162 and Y-177 in `backlog.md`.

- The Accept items of M6.1, M17 and M23, the milestones released without them, run on a server built
  from `main`.

Accept: each run reports pass with evidence; each failure becomes its own backlog item and is fixed
before M26.

## M27 — Scale and safety

Status: done on 2026-10-23 (#134–#137, #178, #179); items Y-134 to Y-137, Y-178 and Y-179 in `backlog.md`. Part of 0.1.0.

- Rate limits counted in Postgres so several replicas keep them; a workspace audit log; attachment
  limits per channel; OpenTelemetry tracing; deleting a conversation through a 30-day trash and
  redacting a single message.

Accept: two replicas on one database refuse the same request the same way one does; an owner reads who
created, revoked and deleted what in Settings › Audit log, with no content or secret in it; a chat
channel with a 2 MB limit refuses a 3 MB file in the widget; a trace of a reply shows the request, the
job and the SMTP send; an owner trashes a conversation, restores it, trashes it again and it is gone
for good after 30 days, while an agent cannot delete; a redacted message shows as removed in the panel
and the widget and its attachment no longer downloads.

## M28 — Team workflow

Status: done on 2026-10-23 (#138–#144); items Y-138 to Y-144 in `backlog.md`. Part of 0.1.0.

- Teams with inbox access and assignment, automatic assignment, SLA policies on business hours,
  automation rules, macros, saved views and custom fields.

Accept: a new chat conversation is assigned round robin to an online member of the inbox's team, never
over their cap; its first-reply target shows in the list and its breach notifies the assignee and fires
`conversation.sla_breached`; a rule labels and assigns a mail whose subject contains "invoice" without
looping on its own change; a macro replies, labels and closes in one step with undo; a shared view
shows each member only what they may see; a required custom field blocks closing without it.

## M29 — E-mail and reports

Status: released in `v0.1.0` (#145–#147), verified on 2026-10-23 on a running server with Mailpit and signed ingress (DMARC pass and none); real DNS, DMARC and SMTP delivery wait for the hosted server.

- Cc and Bcc on replies with participants kept on the conversation; forwarding a conversation to an
  outside address; a Reports section from daily rollups with CSV export.

Accept: a mail with two Cc addresses becomes one conversation whose reply reaches all three, and a Cc'd
person's answer joins it; a forwarded conversation's reply comes back into it; the Reports section shows
first-reply and resolution times per inbox and member that match `/v1/stats` for today, and an agent
sees only their inboxes.

## M30 — Own domains and content

Status: released in `v0.1.0` (#148–#150), verified on 2026-10-23 on a running server; own domains with the domain marked verified in the database (real DNS behind Caddy and Cloudflare, and an import from a real Zendesk Guide, wait for the hosted server and the owner's accounts).

- Own domains for help centers, roadmap boards and What's new; feedback categories per inbox; help
  articles imported from Zendesk and Help Scout.

Accept: a help center answers on a verified domain behind Caddy and behind Cloudflare; an inbox's own
feedback category appears in the widget and both sample apps without a release; a recorded Zendesk Guide
imports as drafts with their images.

## M31 — More help desks

Status: released in `v0.1.0` (#151–#156), verified on 2026-10-23 with the recorded-answer end-to-end tests against Postgres and the live API's token and access checks; plan by `yuva-migration`. A server kill mid-import was not repeated for the new desks.

- History imports from Front, Freshdesk, Intercom, Crisp and Chatwoot on the M14 engine, read-only, with
  the wizard, guides and MCP tools.

Accept: each import passes against recorded API answers with no real account; killing the server
mid-import loses and duplicates nothing; the inbox shows the history with original dates, nothing unread
and no notification, webhook or push.

## M32 — Integrations and push

Status: released in `v0.1.0` (#157–#159), verified on 2026-10-23 on a running server: GitHub live against a fake GitHub Enterprise, Slack, Linear and APNs/FCM delivery through the end-to-end tests with fake providers; a real Slack app and pushes to real devices wait for the owner's keys.

- Slack notifications and replies, feedback linked to GitHub and Linear issues, push sent by Yuva itself
  through APNs and FCM.

Accept: a new conversation appears in Slack and a reply in its thread becomes a note by the linked
member; closing the linked GitHub issue sets the feedback to Done; with APNs and FCM keys on the app
channel, the Swift and Kotlin samples get the reply push while closed.

## M33 — Single sign-on for members

Status: released in `v0.1.0` (#160, #161), verified on 2026-10-23 with Keycloak 26 by OIDC and SAML in a real browser; the domain claim was marked verified in the database (no public DNS here). SSO required is enforced on workspace access, not at sign-in (`architecture.md` › Single sign-on).

- OpenID Connect and SAML sign-in for a workspace's verified e-mail domains, with optional just-in-time
  membership.

Accept: a member of a claimed domain signs in through Keycloak by OIDC and by SAML; with SSO required, a
session that did not come through the workspace's SSO is refused in that workspace (owners exempt) while
the person can still sign in by code as a reader; every sign-in is in the audit log.

## M26 — Release 0.1.0

Status: released in `v0.1.0` on 2026-10-24 (#129–#132, security findings #180–#197); a clean install from `install.md` serves `/v1/version` 0.1.0.

- A security review of everything added since the 0.0.1 review (#15).
- One version, `0.1.0`, in the server, the contract, every SDK, the chart, the MCP manifests and the
  guides; release notes and a post on the site.

Accept: `v0.1.0` is tagged; the image, npm package, JitPack and SwiftPM builds and the MCP registry
entry all report `0.1.0`; a fresh install from `docs/install.md` works on a clean host.

## M34 — Mail inboxes

Status: released in `v0.2.0` (#163–#165), verified on 2026-10-24 on a server built from main. Decisions in `architecture.md` › Team mail.

- An inbox's purpose, `support` or `mail`; a Mail section in the panel with folders; choosing support,
  mail or both when a workspace starts.

Accept: an owner of a new workspace chooses team mail and lands on `/mail`; a mail to the inbox's
address appears under Inbox, is archived, starred and trashed with undo, and never shows in
Conversations, support stats or a rating request.

## M35 — Writing mail

Status: released in `v0.2.0` (#166–#169), verified on 2026-10-24 on a server built from main with two API replicas; the address proof and the deliverability check were marked passed in the database (no DNS here).

- New mail to many recipients with Cc and Bcc, sending as the member, signatures, member drafts and
  scheduled send.

Accept: a member writes to two people with one Cc from their verified own address with their signature;
all three replies join the conversation; a draft started on a phone opens on a desktop; a mail scheduled
for five minutes ahead goes once with two replicas.

## M36 — Personal mailboxes

Status: released in `v0.2.0` (#170–#172), verified on 2026-10-24 on a server built from main.

- Mailboxes that belong to one member, delegation, and what happens when a member leaves.

Accept: an owner of the workspace gets `404` on every conversation of a member's personal mailbox in the
panel, the API, realtime, search and MCP; a delegate reads and sends on behalf, and loses access at once
when revoked; removing the member hands the mailbox to a named member, and the audit log has each step.

## M37 — Organizing mail

Status: released in `v0.2.0` (#173, #174), verified on 2026-10-24 in the panel and through MCP.

- Mail filters on the automation rules engine and search operators.

Accept: a filter archives and labels mail from a list; `from:` and `has:attachment` find the right
conversations in the panel and through MCP.

## M38 — Team mail acceptance

Status: released in `v0.2.0` (#175, #176), verified on 2026-10-24.

- Guides in en, tr, de and the verifier's run of M34 to M37.

Accept: each run reports pass with evidence; each failure becomes its own backlog item.

## M39 — Bulk actions

Status: released in `v0.2.0`; items Y-198 to Y-200 in `backlog.md`. Independent of team mail; ran alongside it.

- Deleting conversations for good and emptying the Trash, deleting contacts from the panel, and
  selecting many in the content lists.

Accept: an owner empties a Trash of 250 conversations and deletes 30 selected contacts with one
confirmation each, and the audit log has both; 20 help center articles are unpublished at once and
the undo puts them back.

## M40 — Triggered e-mails

Status: M40.1–M40.3 released in `v0.4.0` (#205), verified on 2026-10-28 in the panel; spec `docs/specs/triggered-emails.md`, decisions in `architecture.md` ›
Broadcasts and e-mail designs › Triggered e-mails (M40).

- **M40.1 Server, API and MCP:** broadcasts of kind `triggered` on `contact_identified`, a delay,
  the sending hours, pace and limits of broadcasts, once per contact, a `service` or `marketing`
  basis, back-fill only when asked, the service footer in every footer language with its stop page,
  the waiting list, reports, `skip_triggers` on contacts, MCP tools.
- **M40.2 Panel:** Triggered under Broadcasts: the list, the editor, the start dialog with the
  back-fill count and the service confirmation, the detail page with report and waiting list.
- **M40.3 More triggers:** `subscribed` (a confirmed list subscription) and `attribute_changed`,
  in the API, MCP and panel.

Accept: an app identifies a new user with a verified address and `locale` `tr`; three days later a
service triggered e-mail sends them the Turkish version once, with one-click unsubscribe and the
postal address, and identifying them again sends nothing; users identified before it started get
nothing unless the start back-filled them; a marketing one skips a contact not subscribed to its
list; a reply becomes a conversation in the inbox; the report shows each language; a hosted
workspace cannot start one before approval; another workspace sees none of it.

## M41 — Panel redesign

Status: released in `v0.6.0` (M41.1 to M41.7). Spec `docs/specs/panel-redesign.md`, decision in
`architecture.md` › Panel. Panel only (`web/`), on shadcn; every route, endpoint and shortcut stays.

- **M41.1 Shell:** a 40px header (workspace and product, the pages menu, search, bell, account)
  and a single-select section sidebar replace the icon rail and the list column.
- **M41.2 Home:** an overview (my conversations, waiting for you, today, later today, products,
  recent) with setup as a card on it. Removed in M43: the panel has no home page and opens on New.
- **M41.3–M41.7 Pages:** Inbox and Mail; People, Team, Reports; Broadcasts and Analytics; Feedback
  and roadmap, Help center, Status; Settings, Imports and the setup flows, each with plain inline
  forms, one form per step for multi-step work, and bulk actions on its lists.

Accept: every route that worked before M41 still opens; each section shows its sidebar with exactly
one highlighted item; no page scrolls sideways on a 390px phone; light and dark both pass; an
agent sees no imports; an owner finishes mail setup from the Setup item in the sidebar, which then shows 1/4.

## M42 — Conversation screens redesign

Status: released in `v0.6.0`. Decision in `architecture.md` › Panel. Panel only (`web/`), on shadcn; every
route, endpoint and shortcut stays.

- A conversation is a page: back link with "n of m" and previous/next, title, one meta line, a
  toolbar with assignee, Snooze, Close as the one primary button and a more menu, and a fixed box
  whose thread scrolls on its own with the composer pinned at the bottom.
- E-mail collapses earlier messages, quoted text, and has Reply, Reply all and Forward per
  message; chat has bubbles, read receipts, a visitor line and quick canned replies; a chat whose
  visitor left switches the composer to "Reply by e-mail" when an address is known.
- Collision is one line; the composer has Reply / Internal note tabs, one insert menu and a split
  Send; the side panel is folds (a sheet on a phone).
- Team mail threads use the same page, and a new mail is an inline page instead of a dialog.

Accept: every shortcut in the sheet works in the thread view; a chat opens at its newest message;
on a 390px phone the conversation is a detail page without a section strip and nothing scrolls
sideways; a chat whose visitor left and who has an e-mail address shows "Reply by e-mail" and its
To line.

## M43 — Panel v4

Status: done in `v0.6.0` (M43.1 to M43.8). Spec `docs/specs/panel-v4.md`. Panel only (`web/`), on shadcn;
every route, endpoint and shortcut stays.

- **M43.1 Components and shell:** one app sidebar (workspace menu, personal block, collapsible
  sections, products) replaces the header and the section sidebars; the shared header, list row,
  group header, bulk bar, detail layout, properties panel and list/detail components; on a phone a
  bottom tab bar and a More sheet.
- **M43.2–M43.8 Pages:** each page assembled only from those components, in the order of the spec.

Accept: every route that worked before M43 still opens; the sidebar shows exactly one active item;
no page defines its own header, list row, property row or back bar; on a 390px phone every page is
one column with the tab bar, two-pane pages go list → detail and back, and nothing scrolls
sideways; light and dark both pass.

## M44 — One inbox

Status: released in `v0.6.0`. Spec `docs/specs/one-inbox.md`; it replaces the structure of M41 to M43.

- **M44.1 Inbox:** chat, support mail, team mail and feedback in one list at `/inbox`; views follow
  whose turn it is and live in the address.
- **M44.2 Conversation:** one view for every kind; the separate chat and mail screens are removed.
- **M44.3 Places:** Inbox, People, Campaigns, Public pages and Insights; the product chosen in the
  sidebar scopes all of them.
- **M44.4 API:** a mail inbox can belong to a product (`product_inbox_id`); counts for every view;
  a stored draft is sent together with what happens next.
- **M44.5 Settings:** six pages instead of 22.

Accept: §7 of the spec.

## M45 — New panel

Status: released in `v0.6.0`. Spec `docs/specs/new-panel.md`; the server ships `panel/` (embedded by `make build` and `deploy/Dockerfile`); `web/` stays in the repository as the old panel and is no longer shipped.

- **M45.1** to **M45.5**: the steps of §6 of the spec.
- **M45.6** All languages, notifications and the installed app; the server now ships `panel/`, and CI has a `panel` job.
- **Notification feed:** `GET /v1/me/feed` and `POST /v1/me/feed/read` (`member_feed`, migration
  00150); the header bell shows the unread count and leads to `/notifications`.

- **M45.7 Inbox list and home figures (core A):** `message_count`, `channel_kind`, `waiting_since`, bulk move, SLA breach filters, `closed_by_me` and SLA figures in Home. Accept: counts agree with the database, a bulk move refuses a single id with the move's code, another workspace's id is `not_found`.
- **M45.8 Conversation merge (core B):** `POST /v1/conversations/{id}/merge` with redirects. Accept: a reply to a merged conversation's mail and a widget post to its id land in the target; mismatches answer `409`.
- **M45.9 Feed state (core C):** snooze, done, wake, `total`, counts, SLA policy, broadcast and discussion items. Accept: a snoozed item returns unread at the top when due or on a contact reply; counts equal the lists.
- **M45.10 Report targets and groups (core D):** `report-targets`, two-key `group_by`, `sla_policy`, `week_start`. Accept: two-key groups sum to the one-key groups; a target of an inbox the agent cannot see is not listed.
- **M45.11 Report summary mail (core E):** `me/report-subscription`. Accept: one mail per period, no customer text in the rendered body.
- **M45.12 Preferences and avatar (core F):** time zone, away until, pause, quiet hours, avatar. Accept: away ends on time and assigns waiting; a paused member gets no push but a feed item; an avatar loses its EXIF and is `404` to another workspace.
- **M45.13 Workspace, members, teams, audit, join by domain (core G):** rename, zone, logo, `last_active_at`, team handles, audit export, join by domain. Accept: only owners and admins see `last_active_at`; the export escapes formulas; an unverified domain joins nobody.
- **M45.14 Account (core H):** my invites, leave a workspace, end one session, membership figures, drafts-only grants. Accept: the only owner cannot leave; a drafts-only grant is refused a direct send.
- **M45.15 Grants limited to products (core I):** `inbox_ids` on a grant. Accept: a limited grant sees nothing outside its inboxes, also through realtime and MCP; security review passed.
- **M45.16 Contacts (core J):** contact views, `list_ids`, counts, attribute filters, duplicates, timeline, `verified`, merge `prefer`, import without a list. Accept: an agent counts only visible contacts; the timeline hides visits without `analytics:read`.
- **M45.17 Settings objects (core K):** label and inbox descriptions, `inbox_ids` scopes, reply variables, macro preview. Accept: a field required on close applies only in its inboxes; a preview writes nothing.
- **M45.18 Automation summary and dry run (core L):** `runs` and `automation-rules/preview`. Accept: a preview matches what the saved rule then applies, with no customer text.
- **M45.19 Widget origins seen (core M):** `Channel.origins_seen` and `channel.origin_seen`. Accept: a first load emits one event; refused origins stop at 20 per channel.
- **M45.20 Discussions for the team (core N):** assignee, merge, voters, linked contacts, article draft. Accept: a merge moves each vote once; the article is a draft with no reader name.
- **M45.21 Status monitor range and notice preview (core O):** `30d` and the update preview. Accept: 30 daily buckets; a preview stores and sends nothing.
- **M45.22 Live analytics (analytics A):** realtime `open_chats` and goal completions. Accept: `open_chats` equals open chat conversations of the linked inbox and is absent on share links.
- **M45.23 Funnel report (analytics B):** `compare=previous` and `breakdown=device`. Accept: device steps add up to the totals; `compare` is left out outside the raw window.
- **M45.24 Migration periods (MIG-1):** `MigrationCounts.months` and MCP `ready_since`. Accept: months sum to the planned threads and survive the end of the migration.
- **M45.25 Migration notify (MIG-2):** `PUT /v1/migrations/{id}/notify`, `migration_copied` and `migration_attention` mails. Accept: one mail per member and event, none for keys, no imported content in the body.
- **M45.26 Copy step (MIG-3):** the panel's months bar and checkbox. Accept: the bar shows since when everything is in Yuva; the checkbox sets the member's choice.
- **M45.27 Migration guides (MIG-4):** the guides in en, tr and de. Accept: they describe the months bar and the notify option and match the contract.
- **M45.28 Feed details, feed signal, contacts online (core Q):** `FeedBroadcast.inbox_id` and `send_at`, the member-only `feed.changed` realtime event, `online` on contact list items. Accept: only the member concerned hears `feed.changed`, and only after commit; `online` matches `GET /v1/contacts/{id}/presence`.

Accept: §6 of the spec; the feed lists assignments, mentions, forward answers, SLA misses, failed
scheduled sends and filter forwards, without the caller's own actions, and reading the conversation
reads its items.

## M46 — Campaigns API for the new panel

Status: released in `v0.6.0`. Plan `docs/specs/panel-api-broadcasts.md`. The new panel's Campaigns boards need data the API
did not have; nothing here changes consent, the no-open-rates rule, member-only test sends or the pause
limits.

- **M46.1 Activity and comments:** `broadcast_activity`, `GET .../activity`, comments. Accept: every step and comment is listed newest first and comments change no `updated_at`.
- **M46.2 Sign-off:** request, approve (schedules), request changes, withdraw; the workspace policy, also for keys; feed events `broadcast_approval_requested`, `broadcast_changes_requested`, `broadcast_approved`. Accept: a second owner or admin approves and that schedules it; the requester, keys, tokens and MCP cannot answer; with the policy on nobody schedules alone.
- **M46.3 Suppressions and rates:** `GET /v1/suppressions`, `GET /v1/workspace/broadcast-rates`. Accept: the list and the 30-day rates match the database and the limits the checks use.
- **M46.4 Reports:** report by list, a goal on a broadcast, `GET /v1/broadcasts/triggered-report`. Accept: counts per list add up; goal figures are visits, never people.
- **M46.5 Lists and imports:** how people left, import constants, limits and file size. Accept: leavers match the unsubscribe records; a constant fills only keys the contact lacks.
- **M46.6 Link overlay:** block ids in the report's links, `annotate_blocks` on render. Accept: sent mail never carries block ids.
- **M46.7 Hosted sign-up page:** `/l/{token}`. Accept: the page stores the consent text it showed; the token is opaque.
- **M46.8 Gallery branding:** accent colour and logo upload when creating a design from a starter. Accept: no logo is fetched from a URL.

Accept: every board element the panel report lists as not built reads real data.

## M47 — App updates

Status: done in `v0.8.0`, verified on 2026-12-22; issue #241, plan `docs/specs/app-updates.md`.

- **M47.1 API:** `updates` on app channels, the App Store lookup, `app_update` in the client's inbox settings, MCP.
- **M47.2 SDKs:** the soft prompt and the required screen in `sdk/swift` and `sdk/kotlin`, headless state, `onUpdate`.
- **M47.3 Panel:** the App updates section on an app channel.
- **M47.4 Guides:** `docs/mobile.md` in en, tr and de.

Accept: the Accept section of the spec.

## M48 — Fixes and proof

Status: in progress. Design `docs/specs/m48-fixes.md`; 15 items in `backlog.md`, GitHub milestone "M48 · Fixes and proof".

Everything already shipped is correct, measured and proven on a running server: open bugs, red nightly
checks, stale versions and unproven Accept lines.

Accept:

- Two consecutive runs of Analytics load succeed, with ingest accepting at least 99%.
- A new pull request gets a CLA status; a version left stale fails CI.
- The website and every install snippet name the released version; the guide's Kubernetes backup and
  restore pass in CI.
- The panel budget runs in CI and passes.
- Every line of `docs/specs/m48-fixes.md` §12 has a result and no `fail` is open.

## M49 — Support workflow

Status: built; the check on a running server is open. Design `docs/specs/m49-support-workflow.md`; 28 items in `backlog.md`, GitHub milestone "M49 · Support workflow".

A support team misses nothing and routes work faster: priority, follow, snooze return, delivery failures,
numbers, split, transcripts, holidays and export.

Built: conversation numbers, with their search and reply variable (#267), shown and opened in the
panel (#282); the priority filter and sort of the
conversation list, its counts and saved views (#263); priority and team in bulk changes (#268); closed days
in business hours, with running SLA targets recomputed when the hours change (#271); the
contact's e-mail address or domain as a condition of automation rules (#269); splitting a customer message
into a new conversation through the API (#278); following, the mark of a conversation back from snooze and the
new notification settings in the panel (#283); the contact's e-mail in the rule editor and the members an SLA
policy notifies about unassigned conversations (#284); closed days next to the office hours in the panel (#285);
files of saved replies and macros, copied into the messages they are sent with, through the API (#272);
transcripts mailed to the contact, sent by a member or asked for by the visitor, through the API (#279), and
from the chat widget, which also reloads a conversation that was split (#290);
conversations with their messages as a ZIP of JSON or CSV, for owners and admins, through the API (#280); files on
saved replies and macros in the panel (#286); splitting a conversation and mailing a transcript from the
panel (#287); the exports page of the workspace settings (#289).

Accept: every item of the milestone is closed with its acceptance shown on a running instance (#292).

## M50 — Live chat

Status: built; the check on a running server is open. Design `docs/specs/m50-live-chat.md`; 26 items in `backlog.md`, GitHub milestone "M50 · Live chat".
Built in the panel: reply notifications and pre-chat fields on the chat channel page (#313), greetings by language
on the channel and the inbox (#314), proactive messages on the channel (#315), the
visitor's latest page in the conversation details (#316).

The web widget does what teams expect from a live chat: visitors notice replies, leave their details, get
proactive messages and find help while typing.

Accept: every item of the milestone is closed with its acceptance shown on a running instance (#318).

## M51 — Mobile SDKs

Status: built; the check on a running server is open. Design `docs/specs/m51-mobile-sdks.md`; 16 items in `backlog.md`, GitHub milestone "M51 · Mobile SDKs".

The Swift and Kotlin SDKs offer what the web widget offers: files, unread badge, e-mail capture, help
center, What's new and roadmap.

Accept: every item of the milestone is closed with its acceptance shown on a running instance (#334).

## M52 — Contacts, campaigns and reports

Status: built; the check on a running server is open. Design `docs/specs/m52-contacts-campaigns.md`; 18 items in `backlog.md`, GitHub milestone "M52 · Contacts, campaigns and reports".

Teams manage people and recurring campaigns without leaving Yuva: editing, tags, exports, activity audiences
and busiest hours.

Accept: every item of the milestone is closed with its acceptance shown on a running instance (#352).

## M53 — Public content

Status: built; the check on a running server is open. Design `docs/specs/m53-public-content.md`; 11 items in `backlog.md`, GitHub milestone "M53 · Public content".

Public pages speak the reader's language and feed what readers say back to the team.

Accept: every item of the milestone is closed with its acceptance shown on a running instance (#363).

## M54 — Member apps

Status: in progress. Design `docs/specs/m54-member-apps.md`; 18 items in `backlog.md`, GitHub milestone "M54 · Member apps".

Members work from native iOS and Android apps with any Yuva server (planned as M10; issues #18 and #19): the server
parts first, then the apps.

- **Member access.** Built-in OAuth clients, so a server needs no setup, `YUVA_MEMBER_APPS` to turn them off, a sign-in
  per device and lost-phone sign-out from the panel.
- **Native push.** Encrypted notifications through a relay (`yuva push-relay`, `YUVA_PUSH_RELAY`) that never sees
  content; self-hosted servers use ours without setup. Quick reply from the notification.
- **iOS and Android apps.** iOS 27 (Swift 6.4, SwiftUI) and Android 16+ (Compose, Material 3 Expressive) apps, for the
  App Store and Google Play. One build signs in to any Yuva server: useyuva.com or the member's own server URL, with the
  sign-in on the server's own page. Offline cache and outbox, tablet and foldable layouts, English, Turkish and German.
- **Guides.** [Member apps](member-apps.md) and their [privacy text](member-apps-privacy.md).

Accept: every item of the milestone is closed with its acceptance shown on a running instance (#379); the same store
build works against useyuva.com and a self-hosted server, and a push reaches a real phone through the relay within
seconds while the relay holds no message text.

## M55 — AI agent

Status: in progress: built, not accepted. The release test with real models has not run, so no language is released and
automatic answers need "Answer in other languages too". Design `docs/specs/m55-ai-agent.md`; 29 items in `backlog.md`,
GitHub milestone "M55 · AI agent".

A built-in agent answers customers from the team's help center and documents, or writes drafts for members, and
hands over to a person when it is unsure or asked. Every workspace connects its own Claude or OpenAI key and pays
the provider; Yuva supplies no model. Drafts come first, then chat and apps, e-mail last.

Accept: every item of the milestone is closed with its acceptance shown on a running instance, with the fake
provider; without a key, customers and members see nothing of it.

Accept: automatic answers are released for each model and language only where the release test passes: at most 1
wrong answer in 50, at least 85% of the answerable questions right, at least 13 of 14 handovers made.

Accept: no customer is left without an answer or a notified team when the provider fails, the key is refused, the
budget is spent or the feature is turned off, and no call passes the monthly budget by Yuva's own count.

## 0.1.0 summary

| Milestone | Items | IDs | api | web | sdk | docs | verify | release |
|---|---|---|---|---|---|---|---|---|
| M24 Tidy | 9 (+1 withdrawn) | Y-117–Y-125, Y-133 | 1 | – | 2 | 6 | – | – |
| M25 Acceptance | 3 | Y-126–Y-128 | – | – | – | – | 3 | – |
| M26 Release | 4 | Y-129–Y-132 | 1 | – | – | 1 | – | 2 |
| M27 Scale and safety | 6 | Y-134–Y-137, Y-178–Y-179 | 6 | – | – | – | – | – |
| M28 Team workflow | 7 | Y-138–Y-144 | 5 | 2 | – | – | – | – |
| M29 E-mail and reports | 3 | Y-145–Y-147 | 2 | 1 | – | – | – | – |
| M30 Own domains and content | 3 | Y-148–Y-150 | 3 | – | – | – | – | – |
| M31 More help desks | 6 | Y-151–Y-156 | 6 | – | – | – | – | – |
| M32 Integrations and push | 3 | Y-157–Y-159 | 3 | – | – | – | – | – |
| M33 Single sign-on | 2 | Y-160–Y-161 | 2 | – | – | – | – | – |
