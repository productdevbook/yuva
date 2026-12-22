# Public content (M53)

Public pages speak the reader's language, and what readers say there reaches the team.
Issues: Y-353, Y-355, Y-358, Y-361. Baseline: `v0.8.0`.

## Decisions

- [Change] Every page a reader opens from a link has its words in the 47 languages of the widget and the
  status page. `architecture.md` (M19, M20, M21, M22) says "en, tr and de"; reason: content is written in up
  to 20 languages per page and the frame around it must match. E-mails stay en, tr and de.
- [Exists] One resolver picks the language of every public page, with aliases; no per-page rules.
- [Exists] No on a help article offers an optional comment and e-mail. The rating counts whether or not the
  form is sent. A comment is a `feedback` conversation, category `other`, rating `down`, not a new table.
- [Exists] An article has `visibility`: `public` (default) or `internal`. Internal is for the team: never on a
  public page, client endpoint, widget or card. No decision in `architecture.md` rejects it.
- [Exists] "A final state is published to the web" (M20) becomes: publishing an internal article freezes it
  for the team only. Same publish right as a public one, one rule to learn.
- [Exists] What's new can point to one public mailing list's hosted sign-up page. Entries are still mailed only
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
- [Exists] Help reactions are counters only. `conversations.help_article_id` exists. `listConversations` had no
  filter for it until #355. Help Scout import asks for collections of every visibility and drops it.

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

### Public page [Exists]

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
- [Exists] With JavaScript, No submits the form normally (Yes is still posted in place), so both ways
  show the same page. `sent` is part of the cache key.
- Stored: a new contact without identity (never matched to an existing one by the typed address); a
  typed address goes to `typed_email` with the existing confirmation mail and its limits, and replies are
  mailed only once confirmed ([Exists] typed e-mail rules). The e-mail field shows only when the inbox has
  an e-mail channel that can send. Conversation: inbox's `api` channel, subject the article's title, body the comment.
- Limits: 5 an hour per address; per center 30 an hour per network, 300 an hour in all (`429 rate_limited`).

As built (#355), `help_comment.go`:

- The server's own mailer sends the confirmation, so every inbox can send it; what an inbox may lack is a way
  to mail the replies. The field therefore depends on the inbox's e-mail channel and its SMTP host. A posted
  address is handled the same either way.
- Checked in this order: origin, workspace, article, switch, form, honeypot, text, address, limits. A refused
  form does not use up the limits. The `403` answers are problem documents, the `404` is plain text.
- CRLF from the browser counts and is stored as one line break. Text that is not UTF-8 or holds a NUL, another
  content type and a body over 32 KiB are "could not be read"; that page cannot keep the text.
- The action ends in `#helpful`, so a refusal opens at the form. The contact's locale is the page's.
- "Enter a valid e-mail address." and "Too many requests from here." reuse the list pages' words.

### Contract [Exists]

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

As built (#355):

- With `help_article_id`, `rating` needs no `page_url`; it is dropped with the article. A headless site's
  feedback is always `rating: down`.
- The snapshot is in the translation named by the feedback's `locale`, else the center's default, else any
  published one.
- An article appears in the report's lists by views and No answers as before; `HelpReport.comments` counts
  every article of the center. An unreadable `help_article_id` filter answers `400`.
- The switch does not refuse `help_article_id` on the client and key endpoints: it hides the form.
- The article, the center and the switch are read again when the comment is saved; what changed while the text was
  on its way answers as if it had been so before.
- The filter needs the inbox of the article's center: a comment moved to another inbox stays visible there, but
  not through the filter to a member who sees only that inbox.

### Widget and shadcn [Exists]

After No in the Help app and in the shadcn help article: text area (same limits and texts), an e-mail field
when the contact has no address, Send, Skip by leaving it. Uses `sendFeedback` with `help_article_id`,
`locale`, the session started on send. States: idle, form, sending, sent, failed (text kept, "Try again").
Hidden when `comments` is false or the channel refuses anonymous visitors and none is signed in.

As built (#356):

- "No address" means neither `email` nor `typed_email` on the contact. `allow_email` is true when an address is
  known or typed. A retry of an unchanged comment keeps its `client_id`.
- The comment belongs to the visitor's own contact and is in their conversations, unlike one from the public page.
- The widget opens for nobody on a channel that refuses anonymous visitors until they sign in, so its form needs
  no check of its own to stay hidden there; it has one all the same.
- shadcn: `useYuvaHelpArticle` returns `comment` when it is given `client` and `center`. It opens no new anonymous
  session to decide whether to show the form.

### Panel [Exists]

Help report: a Comments column linking to the inbox filtered by `help_article_id` and `kind=feedback`, closed
ones included, because the filter alone also lists conversations started from the article; article side panel:
"Comments" with the same link. Conversation: the feedback card shows "Article" with title, language and a
link to the editor. Settings of the center: "Ask what was missing after No". States: loading, zero (no
link), error as the report's. Every panel change of this milestone is in all 47 panel languages and works at
390 px, by keyboard, in light and dark.

## Internal articles

### Table [Exists]

Migration 00214 "help article visibility": `help_articles.visibility text NOT NULL DEFAULT 'public'
CHECK (visibility IN ('public','internal'))`.

### Contract

- [Exists] `visibility` on `HelpArticle`, `HelpArticleSummary`, `HelpArticleCreate`, `HelpArticleUpdate`,
  `HelpSearchResult`, `HelpArticleEventData`; `?visibility=public|internal` on the article list and member
  search (`400 validation_failed` "visibility must be public or internal"). Members, keys with `help:read`
  and MCP see both by default; a site built on `/v1` asks for `visibility=public`.
- [Exists] Writers set it while no translation is published. On a published one the publish right is needed:
  agent without it `403 forbidden`, key `403 insufficient_scope` (`help:publish`), OAuth and MCP
  `403 member_session_required`.
- [Exists] `url` is absent for an internal article; every public query excludes it: pages, collections and
  their counts, search, popular, related, path suggestions, sitemap, language lists, client endpoints,
  cards, `help_article_id`, comments. A former public URL answers the center's `404`.
- [Exists] `article_ids` with one: `400 validation_failed` "article_ids: {id} is internal and cannot be sent to
  a customer". Sending a draft or due scheduled reply whose card is of an article that is now internal is
  refused the same way.
- [Exists] Turning a published article internal stores `help.article.unpublished` per published language;
  turning it back stores `published`. Events of internal articles carry `visibility` and no `title`
  or `url`. `help.article.updated` is sent. `changed_at` moves.
- [Exists] Audit `help.article_visibility_changed` `{center_id, number, from, to}`, target `help_article`.
- Deletion, trash, revisions, retention and images are as for any article ([Exists]). Image URLs are
  unguessable but not private: the editor says so under the switch. Cards already sent keep their text.
- Seen by: whoever sees the center's inbox; others `404` ([Exists] `visibleHelpCenter`). The center need not
  be published for the team to read internal articles.

As built (#358), `help_articles.go`, `help_cards.go`, `help_search.go`:

- "Published" is what is published now: an article unpublished in every language is a draft again, and any
  writer may change its visibility. A save that does not change it needs no right and writes nothing.
- No save sent `help.article.updated` for an article's own fields, only for a draft. A change of visibility
  sends it for each translation with its unchanged `version`; other article fields still send none.
- Every change of visibility is audited, also on a draft.
- Import redirects leave internal articles out, and a collection whose only published articles are internal
  counts as not published there. The preview shows the home page and collections as customers see them; an
  internal article itself can be previewed.
- A refused draft keeps its cards, which cannot be edited: it is discarded and written again.

### Import [Exists]

Zendesk articles with a user segment and Help Scout articles of private collections are created
`internal` (before #360 they became ordinary drafts that a bulk publish would expose). A rerun keeps the value a
member chose, also when the source's restriction changes. `HelpImportCounts.internal` counts the articles the
run created as internal. A Help Scout article takes the visibility of the collection it is in when fetched; an
unlisted collection counts as private.

### Panel and MCP

Editor: "Who can read this: Everyone / Team only" with one line saying what each does; changing a published
one asks to confirm ("Customers will no longer see this article." / "This article will become public.").
List: Internal badge and filter. Reply box, in the menu of canned replies, macros and articles (`;`, `H` for
articles alone): internal results marked Internal; choosing one opens it to read, with "Insert text" (the
Markdown as plain reply text), never a card. Typing `/` in the text offers saved replies and macros, no
articles. MCP
`search_help_articles` and `get_help_article` return `visibility`; `draft_help_article` takes it for new
articles; `draft_reply` refuses internal `article_ids` with the message above.

As built (#359): the panel sentences [Exists]. The note on image addresses shows for both choices, and a member
who may not change a published article reads why. As built (#358): the MCP sentence [Exists]. With `article_id`, `draft_help_article` refuses `visibility`.

## Subscribe from What's new

- [Exists] Migration 00215 "changelog subscribe list": `changelogs.subscribe_list_id uuid`, foreign key
  `(workspace_id, subscribe_list_id)` to `mailing_lists`, `ON DELETE SET NULL (subscribe_list_id)`.
- [Exists] `Changelog.subscribe_list_id` and `subscribe_available`; nullable `subscribe_list_id` on create and
  update. Owner, admin or key with `changelog:publish` ([Exists]); a key also needs `lists:read`
  (`403 insufficient_scope`); OAuth tokens `403 insufficient_scope`, as for every change of a changelog.
- [Exists] Errors: list absent or of another inbox or workspace `400 validation_failed` "subscribe_list_id must be a
  mailing list of the changelog's inbox"; status subscriber list `409 list_kind`; not public, archived or no
  sender `409 hosted_page_unavailable` with the existing messages; hosted page off `409
  hosted_page_unavailable` "turn on the list's hosted sign-up page first".
- [Exists] The public home and entry pages show "Subscribe by e-mail" (page's language) linking to the hosted
  page with `?lang=`, only while `hostedPageAllowed` holds. Changing, archiving or deleting the list moves
  `changed_at`. Without a choice the page is byte-for-byte as today. Feed unchanged.
- [Exists] Double opt-in, honeypot, rate limits and consent record of the hosted page.
- [Exists] Panel: in Updates settings a select "Subscribe by e-mail list": None, or the inbox's lists whose hosted
  page is on and can be linked (public, sender ready); none yet: a line linking to Lists; chosen but unavailable: a
  warning saying the link is hidden. A refusal of the list shows at the field.
  `changelog.updated` refreshes it ([Exists]). No audit entry, like the other changelog settings.

As built (#361), `changelog_subscribe.go`:

- OAuth tokens are never offered `changelog:publish`, so the scope check answers before the handler's
  `403 member_session_required`. The MCP tools do not take `subscribe_list_id`.
- Only naming a list needs `lists:read`; `null` does not. Naming the list already chosen is accepted while it is
  unavailable, so a form that sends every field still saves.
- The link needs the list's hosted page on as well as `hostedPageAllowed`. Both are read on every request, not
  taken from `changed_at`: a channel that loses its SMTP account changes no list. `subscribe_available` is the same check.
- The link sits in the page's header with the status page's words. `?lang=` is the language of the page's words,
  also when that is English because the locale has none. The preview shows it too.
- Every save and the deletion of the chosen list moves `changed_at`, so `updated` of the feed and the home
  page's `lastmod` move too, and sends `changelog.updated`.

## Jobs

None new. The typed-e-mail confirmation and webhook fan-out jobs are reused.

## Tests

| File | Covers |
|---|---|
| `api/internal/api/public_words_test.go` | completeness, verbs, direction, aliases; fr, es, ar, ja pages carry no English word |
| `api/internal/api/reader_pages_words_test.go` | list, rating, unsubscribe, confirm pages; `?lang=` kept |
| `api/internal/api/help_comment_test.go` [Exists] | form, refusals, honeypot, limits, typed e-mail, client and key paths, report, filter, other workspace |
| `api/internal/api/help_internal_test.go` [Exists] | every public and client read refuses it; cards, drafts, permissions, events, audit, other inbox `404` |
| `api/internal/api/help_import_test.go` | restricted and private imported internal |
| `api/internal/api/changelog_test.go` [Exists] | list validation, link shown and hidden, permissions |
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
