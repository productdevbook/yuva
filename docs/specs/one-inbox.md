# One inbox (M44)

Status: released in `v0.6.0`. Replaces the navigation and the conversation screens of M41–M43. Where this
file and `panel-v4.md` disagree, this file wins.

## 1. What is wrong today

- What a customer sent lives in six places (My conversations, New, Mentions, Assistants, Team mail,
  Feedback). The person answering has to know which kind of message it was before they can find it.
- New conversations cannot be answered until someone takes them. A team of one or two takes nothing,
  so almost everything stays in New.
- Team mail has five columns at 1440px; the letter itself gets about 325px.
- The sidebar has 18 entries of equal weight, for work done hourly and work done monthly.
- Which list is open is kept in module variables and browser storage (`railView`, the remembered
  chip, the remembered inbox), not in the address. Links, reload and Back lose it.
- Three list implementations and two thread implementations do the same job, and one bundle of
  1.8 MB loads every section before the first message is shown.

## 2. Decisions

1. **One inbox.** Support conversations, team mail and feedback are one list, newest activity first.
   The kind is a filter, never a place.
2. **The views are whose turn it is.** To do (`open`), Waiting (`pending`), Snoozed, Done (`closed`).
   Replying moves a conversation to Waiting; the customer's answer brings it back. These are the
   API's existing statuses.
3. **Nothing has to be taken.** Any conversation can be answered at once. Answering an unassigned one
   assigns it to the sender. Mine and Unassigned are filters, shown only with two or more members.
4. **The address is the state.** View, product, kind, assignee and search are in the URL. No module
   variable or browser storage decides what a page shows.
5. **The message is the page.** At most three columns: sidebar, list, conversation. Details open on
   request beside the conversation, or over it when there is no room. Text is 15px in a column of at
   most 720px.
6. **Five places.** Inbox, People, Campaigns, Public pages, Insights. Pages inside a place are tabs
   in its header. Settings, team and setup are in the workspace menu.
7. **Products are how the team thinks.** The sidebar lists products with their to-do counts; choosing
   one filters the inbox. Every row shows its product's mark instead of the contact's initials.
8. **Each place loads its own code.** Every route is lazy; the first load is the shell and the inbox.

## 3. Addresses

| Place | Address | Tabs |
|---|---|---|
| Inbox | `/inbox`, `/inbox/:conversationId` | To do, Waiting, Snoozed, Done; menu: Mentions, Suggested replies, Starred, Sent, Drafts, Scheduled, Spam, Trash, saved views |
| People | `/contacts` | |
| Campaigns | `/broadcasts` | Broadcasts, Triggered, Lists, Designs |
| Public pages | `/knowledge`, `/updates`, `/board`, `/status`, `/docs` | Help center, Updates, Roadmap, Status, Docs |
| Insights | `/analytics`, `/reports` | Visitors, Support |

Inbox parameters: `view`, `product` (inbox id), `kind` (`chat`, `mail`, `feedback`), `assignee`
(`me`, `unassigned`), `q`. Defaults are left out of the address.

`/`, `/conversations`, `/conversations/:id`, `/mail/…`, `/mentions`, `/assistants`, `/feedback` and
`/feedback/:id` redirect to the matching inbox address with their query kept: notifications and
e-mails already sent link to them.

## 4. Inbox

- **List (360px).** A row is two lines: product mark, sender, time; subject and snippet. Unread is
  bold with a dot. No chips, except feedback's category and an SLA that is due or breached.
  The checkbox replaces the mark on hover, on keyboard focus and while anything is selected; on touch
  a long press selects.
- **Conversation header.** One line of title and one of facts, the same for every kind: subject;
  then sender, product, and only what is out of the ordinary (assigned to someone else, snoozed
  until, SLA due). Status is never repeated: the list already says it. On the right Snooze, Done and a
  menu. Assigning is in the menu and the details, and in the header only with two or more members.
- **Messages.** One reading column, at most 720px, centred, with one left edge shared by the header,
  the messages and the reply box. Sender and time, then text. Actions on a message appear on hover or
  focus and in its menu on touch. Older messages fold to one line. Chat messages from the same sender
  within five minutes are grouped. What the team wrote has a quiet
  background and the customer's words have none, so the two sides are told apart without reading names;
  team notes have the note tint. Recipients are shown only when they differ from the customer and the
  product, delivery only on the last message or when it failed.
- **Reply box.** One line high until it is used, then it grows with the text. A single switch between
  reply and team note. Recipients are one quiet line; it opens for To, Cc, Bcc and reply all.
  Attach, emoji, saved replies and design are icons that appear once the box is open. Send is the
  accent button; its menu holds Send and done, Send later. A suggested reply is offered above the box.
- **After acting.** Done, and Send and done, open the next one on a wide screen and return to the list on a
  phone. Send alone stays on the conversation, so the member sees what went out (#217).
- **Details.** Closed by default and remembered per browser. The contact first, then what can be
  changed (assignee, labels, priority, fields), then earlier conversations. Plain headings and space,
  no bands, no row that repeats the header, nothing shown for an empty value except a way to add it.
- **Phone.** The bottom bar is hidden while a conversation is open.
- **Product marks.** A product without a brand colour gets a stable one from the theme's palette.
- **Keys.** `j`/`k` move and, beside an open conversation, open the next; `Enter` open, `r` reply, `n` note, `e` done, `s` snooze, `x` select, `/`
  search, `?` all keys.
- **Phone bar.** List, then conversation. Bottom bar: Inbox, People, Campaigns, More.

## 5. The other places

- **The product is the scope of the whole panel.** Choosing a product in the sidebar keeps the place
  and narrows it: inbox, people, campaigns, public pages and insights all read `product` from the
  address, and moving between places carries it. A page has no product picker of its own.
- **One header row.** The place's tabs on the left, one primary action on the right. A page's own
  states (draft, scheduled, sent) are one filter menu beside search, not a second row of tabs; a page
  with fixed parts (help center: articles, collections, settings) keeps them in that same menu row.
- **Lists have a readable width.** A list without a detail pane is at most 1040px, centred. Selection
  works as in the inbox: the checkbox appears on hover, focus or while selecting; no "select all" row
  until something is selected.
- **People.** List and person. A person is one page: name and addresses, then their conversations as
  the main content, then lists, notes and fields. No third column repeating them.
- **Insights opens on Overview:** one row per product for the last seven days: visitors, new
  conversations, first reply, rating, each linking to its detail. Then Visitors and Support.
- **Settings has six pages** instead of 22: Products (a product with its channels, addresses, members
  and linked mailbox in one place), Inbox (labels, saved replies, macros, rules, reply times, fields),
  Team, Connections (API keys, webhooks, apps, issue trackers, Slack), Workspace (general, imports,
  sign-in, audit log) and You (profile, signature, addresses, notifications, appearance). Each shows
  its parts as tabs in the header row; old addresses keep working.

## 6. Code

- `features/inbox/` owns the list, the views and the address (`useInboxAddress`); `features/conversation/`
  owns the conversation for every kind. Mail-specific parts (recipients, reply all, forward) are
  pieces of that one conversation view, chosen by `inbox_purpose`.
- Removed once nothing uses them: `railView`, the remembered chip and inbox, `TriagePage`,
  `TriagePreview`, `ChatList`, `MailPage`, `MailList`, `MailNav`, `MailThread`, the sidebar's section
  model.
- No capability is dropped: every action on today's screens has a place on the new one.

## 7. Steps

- **M44.1** Address, the five-place shell, the inbox list and lazy routes.
- **M44.2** One conversation view for chat, mail and feedback; the old screens are removed.
- **M44.3** The other places (§5) and the product as scope.
- **M44.4** A mail inbox can belong to a product, so a product's support and mail are one entry and
  one filter; counts for every view; a stored draft is sent with what happens next in one request.
- **M44.5** Settings in six pages.

Accept: a message of any kind is found, answered and done from `/inbox` without another page; reload
and Back keep the view; a conversation link from an old notification opens; at 1440px the
conversation is at least 720px wide with details closed; the first load is within the
budget of `hamur-panel.md` (`/inbox`: 1,059,254 bytes of JavaScript before compression, catalogs apart; 700 KB was the
first target and was never met); a 390px phone has no sideways scroll; light and dark pass.
