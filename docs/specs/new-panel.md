# New panel (M45)

Status: released in `v0.6.0`. The design was approved as a clickable prototype on 2026-12-04. The new panel lives in
`panel/` and replaces `web/`: the server embeds `panel/dist` (`make build`, `deploy/Dockerfile`); `web/` stays in the repository, no longer shipped. Where this file and `one-inbox.md` disagree, this
file wins.

## 1. Rules

1. **shadcn/ui, preset `b0`** (style `base-nova`, Base UI). `panel/src/components/ui` is what the CLI wrote and
   is not edited. Pages compose it with its own variants; `className` is for layout and the tokens below.
2. **No UI code from `web/`.** What is not UI is carried over: API client, queries, realtime, session, push,
   passkeys, e-mail sanitising, translations.
3. **One way to do a thing.** One list, one page header, one form layout, one way to confirm, one way to undo.
4. **The address is the state.** The addresses of `one-inbox.md` §3 and their redirects stay: e-mails and
   notifications already sent link to them. Changing one value in the address keeps the others.
5. **Nothing the panel can do today is lost.** Each step lists the capabilities of the screens it replaces,
   then ticks them off.
6. **Every page has one focal point** and at most one primary button. What is used monthly is in a menu. An
   empty value is not shown, only a way to add it.

## 2. Look

- **Colour has a job.** Brand orange `#d4431c` (`--primary`): the main button, the selected place. Late red,
  warning amber and good green (`--late`, `--warn`, `--good`) always come with an icon or a word. Each product
  has its own colour, drawn as a soft mark with its first letter. Charts are blue, with grey for the series it
  is compared with. Everything else is neutral.
- **Messages:** the customer grey, the team a light peach (`--team`), a team note pale yellow (`--note`) with a
  lock and "only your team sees this".
- **Type:** Inter; 14px in lists and tables, 15px in messages, page titles 24px, the overview's sentence 36px.
- **Numbers** are tabular, right-aligned in tables, with their change and a sparkline where a trend matters.
- Space and alignment separate things; cards only for a chart or a short list beside one.

## 3. Places

The frame (changed 2026-12-06):
- **Header.** A top header holds the menu button, the workspace and the current place, search, New, the waiting count and the
account.
- **Sidebar.** The sidebar is closed on every page and screen until the menu button opens it as a sheet. It closes after a
choice. It lists Overview, Inbox, People, Campaigns, Public pages, Reports, the products with their waiting
counts, and settings.
- **Tabs.** A place with several pages shows them as underline tabs under its title. A settings part lists its sections on the
left of the form.
- **Body.** The body is a main column plus a right column of about 300px for facts, filters and links. The right column goes
below the main one under 1024px. Pages with nothing for it are one centred column.

- **Overview `/`:** "7 people are waiting for your reply. The longest has waited 19 hours." with Start
  replying, the share per product, first reply, satisfaction and visitors; incoming against finished
  conversations for 14 days; the longest waiting; a table of products. With nobody waiting it says so. A new
  workspace sees its setup steps here instead.
- **Inbox `/inbox`:** To do is sorted by who has waited longest, and each row shows how long. Other views are
  sorted by last activity. Conversation in the middle, the customer beside it from 1280px. Done and Send open
  the next one; Done can be undone.
- **Product `/products/:id`:** visitors, status, last update, help center, newsletter, who is waiting, where
  visitors come from. Each part links to its page, narrowed to this product.
- **People `/contacts`:** a table with search, filters and selection; a person is one page.
- **Lists** are tables on a wide screen and rows on a phone. Creating and quick edits open in a dialog or
  sheet; long work is a page. Forms are one column of at most 640px, with one Save button that appears when
  something changed. Settings are the six pages of `one-inbox.md` §5.
- E-mail keeps its full reading width and its own design; live chat is bubbles.
- Unverified addresses are never copied on a reply unless the member adds them (`architecture.md`,
  Participants).

## 4. API

- `GET /v1/conversations`: `waiting_since` on each item, the time the customer started waiting for a reply
  (absent when nobody waits), and `sort=waiting`, longest first. "Waiting" has one definition, the one
  `GET /v1/home` uses.
- `GET /v1/home`: finished conversations per day and in total; for each product how many wait, since when the
  longest, and the median first reply.

## 5. Code

- `src/app` shell, routes, session gate; `src/lib` what is not UI; `src/features/<area>` pages with their
  queries; `src/components` what two areas share; `src/components/ui` untouched.
- React Router, TanStack Query, `openapi-fetch`, Lingui. oxfmt and oxlint with the root config.
- No file over 300 lines without a reason. No comments except what the code cannot say. Every route is lazy.

## 6. Steps

- **M45.1** Preset `b0`, tokens, shell, inbox, conversation and overview; §4.
- **M45.2** People, product page and reports.
- **M45.3** Campaigns and the e-mail designer.
- **M45.4** Public pages: help center, updates, roadmap, status, docs.
- **M45.5** Settings, team, setup, imports, account.
- **M45.6** All languages, notifications and the installed app, then the server ships `panel/` instead of `web/`.

Accept, for every step: the capability list is ticked; keyboard, 390px phone, light and dark pass in a browser;
no console errors; a first load within the budget of `hamur-panel.md` (JavaScript before compression, catalogs apart:
1,457,719 bytes for `/`, 1,059,254 for `/inbox`; 700 KB was the first target and was never met).
