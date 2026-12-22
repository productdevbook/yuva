# Public content (M53)

Public pages speak the reader's language, and what readers say there reaches the team.
Issues: Y-353, Y-355, Y-358, Y-361. Baseline: `v0.8.0`.

## Decisions

- [Change] Every page a reader opens from a link has its words in the 47 languages of the widget and the
  status page. `architecture.md` (M19, M20, M21, M22) says "en, tr and de"; reason: content is written in up
  to 20 languages per page and the frame around it must match. E-mails stay en, tr and de.
- [Exists] One resolver picks the language of every public page, with aliases; no per-page rules.
- [New] No on a help article offers an optional comment and e-mail. The rating counts whether or not the
  form is sent. A comment is a `feedback` conversation, category `other`, rating `down`, not a new table.
- [New] An article has `visibility`: `public` (default) or `internal`. Internal is for the team: never on a
  public page, client endpoint, widget or card. No decision in `architecture.md` rejects it.
- [Change] "A final state is published to the web" (M20) becomes: publishing an internal article freezes it
  for the team only. Same publish right as a public one, one rule to learn.
- [New] What's new can point to one public mailing list's hosted sign-up page. Entries are still mailed only
  by a reviewed broadcast (M22, [Exists]).

## Today (read in code)

- [Exists] `helpLanguages`, `changelogLanguages`, `roadmapLanguages` held en, tr, de and fell back to English
  field by field (`help_words.go`, `changelog_words.go`, `roadmap_words.go`) until #353. `listLanguages`,
  `ratingLanguages`, `unsubscribeLanguages` held en, tr, de and `confirmPage` was English only
  (`email_confirm.go`) until #354. `statusLanguages` has 47; `homeLocales` lists them with their direction.
- [Exists] Until #353 `statusLanguage` matched exact tag then base, so `pt`, `zh`, `zh-TW`, `no` showed English,
  and `fa` content was left to right; the roadmap chooser offered en, tr, de and its idea and stage links
  dropped `?lang=`; the chat embedded on public pages got no `locale`.
- [Exists] Until #354 `/status/{slug}/subscribe` used the page's locale and ignored `?lang=`, and the rating and
  thread unsubscribe pages used the inbox's locale although their e-mail used the contact's.
- [Exists] Help reactions are counters only. `conversations.help_article_id` exists. `listConversations` has no
  filter for it. Help Scout import asks for collections of every visibility and drops it.

## Languages

### Resolver [Exists]

`publicLanguage(tag)` returns one of the 47 codes and a direction. Order: exact (case-insensitive, `_` as
`-`), then alias, then base language, else `en`. Aliases: `zh`, `zh-CN`, `zh-SG` to `zh-Hans`; `zh-TW`, `zh-HK`,
`zh-MO` to `zh-Hant`; `pt` to `pt-BR`; `no`, `nn` to `nb`; `iw` to `he`; `in` to `id`.
Direction follows the content's tag, also without words: `ar`, `he`, `ur`, `fa`, `ps`, `sd`, `ug`, `yi`, `dv`,
`ckb` are `rtl`. `<html lang>` stays the content's tag. `statusLanguage` uses the same aliases.

As built (#353), `public_language.go`:

- `publicLanguage(tag)` returns the code and whether one was found; `publicDirection(tag)` the direction. Exact
  and alias are tried again after each cut of the last subtag, so `zh-Hant-HK`, `pt-AO` and `nn-NO` resolve too.
- Status pages and boards in their own language carry the page's or inbox's tag in `<html lang>` and take the
  direction from it; with `?lang=` they carry the chosen code. `?lang=` naming the own language is not kept on links.
- The language list of a center or changelog names `pt` "Português", `no` "Norsk" and `nn` "Norsk nynorsk", not
  the language whose words they borrow.

### Words

- [Exists] Help, changelog and roadmap tables are complete for all 47 codes. Reuse the wording of the
  widget's catalogs for the same phrases.
- [Exists] Counts: a language whose noun has more than two forms uses a neutral form in the many field
  ("Articles: %d"), so no number reads wrong.
- [Exists] A test fails when a table lacks a language, leaves a field empty, or changes a field's `%` verbs.
- [Exists] Roadmap: the status page's `<select>` chooser with all 47; `?lang=` is kept on every link of the
  board (cards, stage, crumbs, home).
- [Exists] `<yuva-chat locale="…">` on help and roadmap pages carries the page's language.
- [Exists] `openapi` `StatusPage.locale` and the guides state the real list.
- As built (#353): `locale` is the resolved code, so the chat and the page's words match. Canonical links and
  structured data of a board stay without `?lang=`. "Powered by Yuva" was English in `ja` and `ko` on every public
  page and is translated.

### Other reader pages [Exists]

List pages (confirm, preferences, unsubscribe, hosted sign-up, status subscribe, outreach stop), rating
page, thread unsubscribe page, e-mail confirm page. Language, first that exists: the contact's locale when
the link names a contact; `?lang=`; the inbox's default (status subscribe: the page's). `<html lang dir>`
set; layout uses logical CSS. `?lang=` is carried by the form action, redirects and back links. Status
page links to Subscribe with its current `?lang=`; a subscriber made by a form stores that language.
Recorded consent text is the text shown.

As built (#354), `readerLanguage` in `public_language.go`, words in `list_words.go` and `reader_words.go`:

- `<html lang dir>` follow the words shown, not the contact's tag: these pages are all words, so a `fa` contact
  reads English left to right. A contact locale without words gives way to a valid `?lang=`.
- `?lang=` naming the fallback's own language, or none of the 47, is not kept on links. It is kept when the
  contact's language is the one shown.
- Expired and used e-mail confirm links still speak the contact's language. A link that names nobody uses
  `?lang=`, else English.
- The status page's Subscribe button is a GET form, so it carries `lang` as a hidden field as well.
- The consent record's page URL stays without `?lang=`. Mails to a subscriber in another language are English.

## Comments after No

### Public page [New]

- `POST /help/{slug}/{locale}/articles/{number}-{slug}/comment` (also under `YUVA_HELP_URL` and own domains),
  `application/x-www-form-urlencoded`, at most 32 KiB. Fields: `comment` (required, trimmed, 1–2,000
  characters), `email` (optional), `website` (honeypot: filled means answer as success, store nothing).
  No session, no time token (the page is cached); `Sec-Fetch-Site: cross-site` answers
  `403 origin_not_allowed`.
- Success: `303` to `…?thanks=down&sent=1#helpful`, `Cache-Control: no-store`.
- Refusals render the article with the message above the form, the typed text kept, `no-store`:
  `400` empty, too long, bad address, form not readable; `429` with `Retry-After`. Messages are in the page's
  language; English: "Write a few words first.", "Keep it under 2,000 characters.", "Enter a valid e-mail
  address.", "The form could not be read. Please send it again.", "Too many requests from here. Try again
  in a while."
- Unknown, unpublished or internal article, unpublished center, workspace not live: the plain `404` of the
  center. Comments off: `403 comments_off` "this help center takes no article comments".
- Form states under "helpful": asked (Yes, No); after No the form (label "What was missing?", hint "Do not
  include passwords or card numbers.", "Your e-mail, if you want an answer", button "Send", the change
  button stays); after Yes the thank-you line only; sent: "Thank you. The team will read it."; error.
- [Change] With JavaScript, No submits the form normally (Yes is still posted in place), so both ways
  show the same page. `sent` is part of the cache key.
- Stored: a new contact without identity (never matched to an existing one by the typed address); a
  typed address goes to `typed_email` with the existing confirmation mail and its limits, and replies are
  mailed only once confirmed ([Exists] typed e-mail rules). The e-mail field shows only when the inbox can
  send that confirmation. Conversation: inbox's `api` channel, subject the article's title, body the comment.
- Limits: 5 an hour per address; per center 30 an hour per network, 300 an hour in all (`429 rate_limited`).

### Contract [New]

- `ClientFeedbackCreate.help_article_id` (uuid, also multipart): kept when it is a published public article
  of the inbox's center, else dropped silently (as `ClientConversationCreate`). Sets `rating: down` when no
  rating was sent.
- `FeedbackCreate.help_article_id` (API key, headless sites): same, but `400 validation_failed`
  "help_article_id must be a published article of the inbox's help center".
- `Feedback.article` `{id, number, title, locale, url}`, a snapshot; `conversations.help_article_id` is set.
  It does not add to the report's "conversations started".
- `HelpCenter.article_comments` (boolean, default true; `HelpCenterCreate`/`Update`, managers only) and
  `ClientHelp.center.comments` (false also when the center has it off).
- `HelpReportArticle.comments` and `HelpReport.comments`: feedback with that article and rating `down` in
  the window, not spam or trashed.
- `GET /v1/conversations?help_article_id=`; usual inbox visibility and `conversations:read`; another
  workspace's or unseen article gives an empty list.

### Widget and shadcn [New]

After No in the Help app and in the shadcn help article: text area (same limits and texts), an e-mail field
when the contact has no address, Send, Skip by leaving it. Uses `sendFeedback` with `help_article_id`,
`locale`, the session started on send. States: idle, form, sending, sent, failed (text kept, "Try again").
Hidden when `comments` is false or the channel refuses anonymous visitors and none is signed in.

### Panel [New]

Help report: a Comments column linking to the inbox filtered by `help_article_id`; article side panel:
"Comments" with the same link. Conversation: the feedback card shows "Article" with title, language and a
link to the editor. Settings of the center: "Ask what was missing after No". States: loading, zero (no
link), error as the report's. Every panel change of this milestone is in all 47 panel languages and works at
390 px, by keyboard, in light and dark.

## Internal articles

### Table [New]

Migration "help article visibility": `help_articles.visibility text NOT NULL DEFAULT 'public'
CHECK (visibility IN ('public','internal'))`.

### Contract

- [New] `visibility` on `HelpArticle`, `HelpArticleSummary`, `HelpArticleCreate`, `HelpArticleUpdate`,
  `HelpSearchResult`, `HelpArticleEventData`; `?visibility=public|internal` on the article list and member
  search (`400 validation_failed` "visibility must be public or internal"). Members, keys with `help:read`
  and MCP see both by default; a site built on `/v1` asks for `visibility=public`.
- [New] Writers set it on an article never published. On a published one the publish right is needed:
  agent without it `403 forbidden`, key `403 insufficient_scope` (`help:publish`), OAuth and MCP
  `403 member_session_required`.
- [Change] `url` is absent for an internal article; every public query excludes it: pages, collections and
  their counts, search, popular, related, path suggestions, sitemap, language lists, client endpoints,
  cards, `help_article_id`, comments. A former public URL answers the center's `404`.
- [New] `article_ids` with one: `400 validation_failed` "article_ids: {id} is internal and cannot be sent to
  a customer". Sending a draft or due scheduled reply whose card is of an article that is now internal is
  refused the same way.
- [New] Turning a published article internal stores `help.article.unpublished` per published language;
  turning it back stores `published`. Events of internal articles carry `visibility` and no `title`.
  `help.article.updated` is sent as for any save. `changed_at` moves.
- [New] Audit `help.article_visibility_changed` `{center_id, number, from, to}`.
- Deletion, trash, revisions, retention and images are as for any article ([Exists]). Image URLs are
  unguessable but not private: the editor says so under the switch. Cards already sent keep their text.
- Seen by: whoever sees the center's inbox; others `404` ([Exists] `visibleHelpCenter`). The center need not
  be published for the team to read internal articles.

### Import [Change]

Zendesk articles with a user segment and Help Scout articles of private collections are created
`internal` (today they become ordinary drafts that a bulk publish would expose). A rerun keeps the value a
member chose. `HelpImportCounts.internal`.

### Panel and MCP

Editor: "Who can read this: Everyone / Team only" with one line saying what each does; changing a published
one asks to confirm ("Customers will no longer see this article." / "This article will become public.").
List: Internal badge and filter. Reply box and `/` palette: internal results marked Internal; choosing one
opens it to read, with "Insert text" (the Markdown as plain reply text), never a card. MCP
`search_help_articles` and `get_help_article` return `visibility`; `draft_help_article` takes it for new
articles; `draft_reply` refuses internal `article_ids` with the message above.

## Subscribe from What's new

- [New] Migration "changelog subscribe list": `changelogs.subscribe_list_id uuid`, foreign key
  `(workspace_id, subscribe_list_id)` to `mailing_lists`, `ON DELETE SET NULL (subscribe_list_id)`.
- [New] `Changelog.subscribe_list_id` and `subscribe_available`; nullable `subscribe_list_id` on create and
  update. Owner, admin or key with `changelog:publish` ([Exists]); a key also needs `lists:read`
  (`403 insufficient_scope`); OAuth and MCP `403 member_session_required`.
- Errors: list absent or of another inbox or workspace `400 validation_failed` "subscribe_list_id must be a
  mailing list of the changelog's inbox"; status subscriber list `409 list_kind`; not public, archived or no
  sender `409 hosted_page_unavailable` with the existing messages; hosted page off `409
  hosted_page_unavailable` "turn on the list's hosted sign-up page first".
- [New] The public home and entry pages show "Subscribe by e-mail" (page's language) linking to the hosted
  page with `?lang=`, only while `hostedPageAllowed` holds. Changing, archiving or deleting the list moves
  `changed_at`. Without a choice the page is byte-for-byte as today. Feed unchanged.
- [Exists] Double opt-in, honeypot, rate limits and consent record of the hosted page.
- Panel: in Updates settings a select "Subscribe by e-mail list": None, or the inbox's lists with a hosted
  page; none yet: a line linking to Lists; chosen but unavailable: a warning saying the link is hidden.
  `changelog.updated` refreshes it ([Exists]). No audit entry, like the other changelog settings.

## Jobs

None new. The typed-e-mail confirmation and webhook fan-out jobs are reused.

## Tests

| File | Covers |
|---|---|
| `api/internal/api/public_words_test.go` | completeness, verbs, direction, aliases; fr, es, ar, ja pages carry no English word |
| `api/internal/api/reader_pages_words_test.go` | list, rating, unsubscribe, confirm pages; `?lang=` kept |
| `api/internal/api/help_comment_test.go` | form, refusals, honeypot, limits, typed e-mail, client and key paths, report, filter, other workspace |
| `api/internal/api/help_internal_test.go` | every public and client read refuses it; cards, drafts, permissions, events, audit, other inbox `404` |
| `api/internal/api/help_import_test.go` | restricted and private imported internal |
| `api/internal/api/changelog_test.go` | list validation, link shown and hidden, permissions |
| `sdk/js/test/client.test.ts` | feedback carries `help_article_id` |

## Docs

en, tr and de in the same commit: `help-center.md` (languages, comments, internal), `whats-new.md`
(languages, subscribe), `roadmap-board.md`, `status-pages.md`, `lists.md` (page languages), `widget.md`,
`webhooks.md`. `openapi.yaml` descriptions. `architecture.md` M19–M22 sentences, and `roadmap.md` M53
(orchestrator).

## Left out

- E-mail languages (confirmation, rating request, digest, changelog mail): a separate catalogue; en, tr, de.
- Translating content (articles, entries, ideas), `Accept-Language` redirects.
- Comments after Yes; files on a comment; a comment form on What's new or roadmap ideas (ideas have replies).
- Visibility per team, segment or signed-in customer; internal collections; bulk visibility change.
- A subscribe link in the widget or Swift and Kotlin SDKs; several lists per changelog.
- AI summaries of comments, open tracking.
