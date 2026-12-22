# Help center

A help center answers common questions in writing, where customers look first: public pages for your
product with collections and articles in several languages, searchable from the page, from the home
screen of the [web widget](widget.md), in your [app](mobile.md) and from the reply box of your team. It belongs to an inbox, so
a customer who still needs help writes to the same inbox, and the searches that found nothing tell you
which article to write next.

The public pages are plain HTML rendered by your Yuva server, without a panel and without required
JavaScript. Each inbox has at most one help center. Product documentation stays on your own site; the
help center holds support articles written in Yuva.

## 1. Create and publish a center

In the panel: Help in the sidebar, then create a help center on the inbox. Owners and admins create
and change centers; see [who may publish](#drafts-and-publishing) for articles.

| Setting (API field) | Meaning |
|---|---|
| Name (`name`) | Up to 100 characters. |
| Description (`description`) | Up to 1,000 characters, shown on the home page. |
| Address (`slug`) | 3 to 48 characters: `a-z`, `0-9` and inner hyphens. Unique on the server; some words are reserved. |
| Languages (`locales`), default (`default_locale`) | Up to 20 [languages](widget.md#languages) the center publishes; the default is one of them. |
| Logo (`logo_url`), accent colour (`accent_color`) | An `https` image and a colour such as `#2563eb`. |
| Site link (`site_url`) | Your product, an `http(s)` link. |
| Chat (`chat_channel_id`) | A [chat channel](widget.md) whose chat the pages offer under "Still need help?". A conversation started there carries the article the visitor read. |
| Analytics (`analytics_property_id`) | A website of [Analytics](analytics.md) that counts cookieless page views of the public pages. |
| Agents may publish (`agents_may_publish`) | Off by default. See below. |
| Ask what was missing after No (`article_comments`) | On by default. See [Comments after No](#comments-after-no). |
| Published (`published`) | Off by default. An unpublished center answers `404` to everyone but your team, which previews it in the panel. |

Renaming the address keeps the old one: it stays reserved for the center and every public address
under it redirects to the new one.

Over the API: `POST /v1/help-centers` with `inbox_id`, `name` and `slug`, then
`PATCH /v1/help-centers/{centerId}` with `{"published": true}`.
`GET /v1/help-centers/{centerId}/preview` returns a page as visitors would see it, also while the
center is unpublished.

## 2. Collections and articles

A *collection* groups articles, such as "Billing" or "Getting started", with an icon from a fixed set
and one level of sub-collections at most. An *article* is in one collection or none and has one
*translation* per language. Collections have a name and a description per language; one with no
published article in a language is left out in that language.

An article is written in Markdown: headings, lists, tables, code, links and images. Raw HTML is
removed, and images stay only when you uploaded them to your workspace. Upload from the editor, or
`POST /v1/help-centers/{centerId}/images` (same types, sizes and re-encoding as [e-mail
images](designs.md#4-images); the answer carries the Markdown to paste). An image that no draft uses
and no published article showed is deleted a week after its upload.

| Field | Limit |
|---|---|
| Title (`title`) | 3 to 200 characters. |
| Body (`body`) | Markdown, up to 100,000 characters. |
| Keywords (`keywords`) | Up to 500 characters of extra search words, such as synonyms. |
| Address (`slug`) | Made from the title, editable. A wrong slug in a URL redirects to the right one, so renaming an article breaks no link. |
| Pages (`paths`) | Up to 20 page paths such as `/billing/*`. The widget suggests the article as a best match on those pages. |
| Who can read it (`visibility`) | `public` (default) or `internal`, see [internal articles](#internal-articles). |

A workspace has at most `YUVA_HELP_MAX_ARTICLES` articles ([Configuration](configuration.md#help-center));
beyond that, creating one answers `422 hosted_limit`.

Over the API, under `/v1/help-centers/{centerId}`: `/collections`, `/articles` and
`/articles/{articleId}`. `GET /articles` filters by `collection_id`, `locale`, `state` and
`visibility`.

## Drafts and publishing

A translation has a working draft and, once published, a frozen published copy. Saving changes only
the draft; the public page changes when you publish.

- **Saving.** Every save carries the `base_version` the editor loaded. If someone saved in between, the
  save is refused with `409 version_conflict` and the answer holds the translation as it is now, so
  nobody overwrites another person's work. Other open editors are told that the article changed.
- **Publishing.** Publish freezes the draft, renders it and puts it on the web; unpublish takes the
  translation off the web and keeps its draft. A translation shows "changes not published" while its
  draft differs from the published copy.
- **Who may publish.** Agents with access to the inbox write drafts, collections and translations.
  Owners and admins also publish, unpublish, delete published articles and change the center's
  settings. Turn on Agents may publish (`agents_may_publish`) to let agents with access to the inbox
  publish too.
- **Assistants and OAuth.** [MCP](mcp.md#help-center-from-an-assistant) tools and OAuth tokens never
  publish, whatever the setting: an assistant writes a draft and a member publishes it. API keys can
  publish with the scope `help:publish`.

Over the API: `PUT /v1/help-centers/{centerId}/articles/{articleId}/translations/{locale}` saves a
draft, and `POST` to the same path with `/publish` or `/unpublish` publishes or unpublishes it.
[Webhooks](webhooks.md) send `help.article.published`, `help.article.unpublished` and
`help.article.deleted`.

## Internal articles

An article with `visibility` `internal` is for your team: how to approve a refund, whom to call, what not
to promise. Everyone who sees the center's inbox finds it next to the public ones, also while the center is
not published. Customers never do: it is on no public page, in no collection count, search, suggestion or
sitemap, in no widget or app, and its former public URL answers `404`. It cannot be sent as an
[article card](#article-cards-in-conversations).

Choose Everyone or Team only under Who can read this, beside the article's text. Changing a published
article asks you to confirm. The article list marks internal articles and can show only them. Over the API,
send `visibility` when you create the article or with
`PATCH /v1/help-centers/{centerId}/articles/{articleId}` and `{"visibility": "internal"}`.

- **Who may change it.** Everyone who writes articles, while no translation is published. Once one is, only
  those who may publish: an agent gets `403 forbidden`, an API key without `help:publish`
  `403 insufficient_scope`, an assistant or OAuth token `403 member_session_required`.
- **Publishing.** An internal article has a draft and a published copy like any other, published under the
  same right; the published copy is for the team. It has no `url`.
- **What it sends.** A published article that becomes internal sends `help.article.unpublished` for each
  published translation, and `help.article.published` when it becomes public again. Events of an internal
  article carry `visibility` and no title. The [audit log](operations.md#audit-log) records each change as
  `help.article_visibility_changed` with `from` and `to`.
- **Your own site.** `GET /articles` and `GET /search` under `/v1/help-centers/{centerId}` return both kinds to
  members and API keys. A site built on them asks for `visibility=public`.
- **The AI agent.** Where the inbox has an AI agent set up, it uses a published internal article only for drafts that a
  member reads first, and the draft says that it used team-only content. The article's details in the panel have the
  choice under "AI agent": "Use", "Do not use" and, for a team-only article, "Tell customers". Over the API, `PATCH`
  the article with `{"ai_use": "answers"}` to let the agent also tell customers what it says, never with a link to
  it, or with `{"ai_use": "never"}` to keep any article, public or internal, from the agent. That needs the right to publish,
  also for a draft; an assistant or OAuth token cannot do it. An article that becomes internal loses the mark
  `answers`. The audit log records `help.article_ai_use_changed`.
  See [AI agent](ai-agent.md).
- **Images** of an internal article have addresses nobody can guess, but whoever has the address can open the
  image.

## Languages and translations

A center publishes the languages in `locales`; articles and collections are written in those only
(`400 locale_not_offered` otherwise). Yuva runs no translation model: a translation is text you or
your team write. The editor shows the default-language text next to the one you are translating, marks
translations older than the default and lists the missing ones.

The public pages follow the language in their address (`/en/…`, `/tr/…`); Yuva does not redirect from
the browser's language. Every page lists its other published languages for search engines. The words
of the page itself (search, "Was this helpful?") come in the widget's [47 languages](widget.md#languages): `zh`
shows Simplified and `zh-TW` Traditional Chinese, `pt` Brazilian Portuguese, `no` and `nn` Norwegian
Bokmål, another region its base language, and any other language English. Arabic, Hebrew, Persian, Urdu
and other right-to-left languages are laid out right to left, also when the page's words are English.
The chat on the page uses the page's language. The widget picks the visitor's language from the center's list (exact match, then the
base language, else the default) and shows an article in the default language when it has no
translation in theirs.

## Revisions

Each translation keeps its last 50 revisions: a saved draft (at most one every 10 minutes per author),
every publish and every restore. Open the history of a translation and restore a revision into the
draft; it is published only when you publish. Over the API:
`GET …/translations/{locale}/revisions` and `POST …/revisions/{revisionId}/restore`.

## Public pages

Each published center is at `/help/{slug}` on your server, or at `<YUVA_HELP_URL>/{slug}`. Under it:

| Address | Page |
|---|---|
| `/{locale}/` | Home: search, collections and popular articles. |
| `/{locale}/collections/{number}-{slug}` | A collection with its sub-collections and articles. |
| `/{locale}/articles/{number}-{slug}` | An article with a table of contents, related articles and "Was this helpful?". |
| `/{locale}/search?q=` | Search results. |
| `/sitemap.xml` | Every published page, for search engines. |

"Was this helpful?" works without JavaScript: the Yes and No buttons post a form to
`/{locale}/articles/{number}-{slug}/helpful` and the page comes back with `?thanks=up` or
`?thanks=down`, showing a thank-you line and a button to change the answer. A script posts a Yes in
place when it can. Pages are cached for a minute and set a canonical link, alternates for every
language, Open Graph tags and structured data. Public pages answer 120 requests a minute per address.

`YUVA_HELP_URL` is an origin you point at the server, such as `https://help.example.com`. Set it in
[Configuration](configuration.md#help-center); centers are then at `<origin>/{slug}`, and the origin must differ from `YUVA_PUBLIC_URL`.
A center can also have its own domain, such as `help.example.com`: add it in the center's settings,
create the CNAME and TXT records shown there, and once they are verified the center answers at `/` on that
domain (the server setting is `YUVA_STATUS_DOMAINS` in [Configuration](configuration.md)). `YUVA_HELP=off` removes help centers altogether: their
routes answer `404`.

### Comments after No

A reader who answers No is asked what was missing. The No counts whether or not they write anything, and
the form works without JavaScript.

- **What readers see.** A text field of up to 2,000 characters and, when the inbox has an e-mail channel
  that can send, a field for their e-mail address. After sending: "Thank you. The team will read it."
- **Where it arrives.** In the center's inbox as [feedback](webhooks.md) of the category `other` with the
  rating `down`, on the inbox's `api` channel. The subject is the article's title, and `feedback.article`
  holds the article's `id`, `number`, `title`, `locale` and `url`. Automations, assignment and
  notifications treat it like other feedback. In the panel the conversation links to the article, and the
  Comments number in the report and beside the article opens its comments in the inbox.
- **Answering.** Each comment comes from a new contact. An address a reader types gets a confirmation
  mail first and is never matched to a contact you already have; your replies are e-mailed once it is
  confirmed, also those you wrote before. An address one of your contacts already has gets no
  confirmation: `feedback.allow_email` is `false` and your replies to that comment are not e-mailed.
  Without an address the reader cannot be answered.
- **Limits.** 5 comments an hour per address, 30 per network and center, 300 per center.
- **Turning it off.** Switch off Ask what was missing after No in the center's settings, or
  `PATCH /v1/help-centers/{centerId}` with `{"article_comments": false}`. Yes and No stay.

The form posts to `/{locale}/articles/{number}-{slug}/comment`. On your own pages, send
`help_article_id` with `POST /client/v1/feedback` (an id that is not a published article of the inbox's
center is dropped) or, from your server, with `POST /v1/feedback` (it answers `400 validation_failed`).
`GET /v1/conversations?help_article_id=` lists an article's comments and the conversations started from it;
add `kind=feedback` for comments alone.

## Search and the report

The panel, the widget, the public pages and assistants share one full-text search per language. All
words must match and the last one matches as a prefix, so results appear while typing; when no article
has every word, articles with some of them are shown. Titles weigh most, then keywords, then the body.
Members' searches in the panel are not counted, nor are the widget's
[article suggestions](widget.md#what-visitors-see) while a visitor types a message.

The report (Help → the center → Report, or `GET /v1/help-centers/{centerId}/report?days=7|30|90`)
shows, for the last 7, 30 or 90 days:

- the most viewed articles, the share of Yes against No, conversations started from an article,
  comments left after No and times it was sent as a card;
- searches, and the searches that found nothing, most frequent first: the articles to write next;
- the articles with the most No answers: the ones to improve.

Counters keep no visitor data. Views are approximate: one per address, article and hour, and pages a
CDN served are not seen. Searches that look like an e-mail address, a URL or a number are counted as
`(scrubbed)`.

## In the web widget

When the inbox has a published center, the [widget](widget.md#what-visitors-see)'s home screen gets a
search field and a Help center app. It shows the best matches for the page the visitor is on (from
the articles' `paths`), the popular articles and the collections, opens articles inside the panel
and asks "Was this helpful?". A button at the bottom starts a conversation. When the visitor writes
after reading an article, the conversation records it as `help_article_id`, and your team sees which
article the customer read first. The id is kept only for a published, public article of the inbox's center.

After No the visitor is asked "What was missing?": a text of up to 2,000 characters and, when neither their account nor an
earlier message gave an e-mail address, a field for one. The answer arrives as described in
[Comments after No](#comments-after-no), with these differences: it comes from the visitor's own contact on the chat
channel, the visitor finds it under their messages and reads your replies there, and the limits are those of the widget's
feedback. If sending fails, the text stays. The form is hidden while the center's comments are off, and when the channel
refuses anonymous visitors and nobody is signed in.

For your own interface, the [shadcn components](https://useyuva.com/shadcn) `yuva-help`,
`yuva-help-search`, `yuva-help-article` and the hooks in `use-yuva-help` use the same
`/client/v1/channels/{channel_key}/help` endpoints of the [headless client](headless.md). `yuva-help-article` has the same
form after No, and `useYuvaHelpArticle` returns it as `comment` when you pass it what `useYuvaHelp` returned.

## In your app

The [iOS and Android SDKs](mobile.md#views) show a Help center row above the conversations when the inbox has a published
center, and `YuvaHelpView` opens it from any place in your app. It has the same search, popular articles, collections
and "Was this helpful?" as the widget, without best matches, since an app has no page paths. "Message us" under an
article records it as `help_article_id`.

## Article cards in conversations

In a conversation, the button for canned replies, macros and help articles in the reply box (`;`, or `H` for
articles alone) finds published articles. Pick up to three and send: the customer gets a card with the title and an excerpt in their language (the
contact's, else the inbox's, else the center's default). In the chat the card opens the article inside
the widget or your app; by e-mail the text part has "Title - URL" and the HTML part a block with a link, without
tracking. Over the API, `POST /v1/conversations/{id}/messages` takes `article_ids`, up to 3 published
articles of the inbox's center. If you unpublish an article later, old messages stay readable and the
link shows the center's not-found page.

An [internal article](#internal-articles) is marked Internal in that list. Choosing it opens it for you to
read, and Insert text copies its Markdown into the reply, where you can edit it. It cannot be sent as a card: `400 validation_failed`, `article_ids: {id} is
internal and cannot be sent to a customer`. A draft or scheduled reply whose article became internal in the
meantime is refused the same way; a scheduled one goes back to a draft with that error. Write the reply again
without the card.

## Import from Zendesk or Help Scout

Bring a help center you already have into this one, as drafts. Nothing is published and the source
is only read.

- **Zendesk Guide.** Use a Zendesk migration that is signed in (Move to Yuva); its read-only sign-in
  is reused, no new permission is asked. Categories become collections, sections their
  sub-collections (a section inside a section becomes `Parent / Child`). Every article comes with
  each translation in a language the center offers; other languages are listed as skipped, so add the
  language to the center's locales and import again.
- **Help Scout Docs.** Create a Docs API key in Help Scout (Your Profile, API Keys) and give it to the
  import; Yuva keeps it sealed until the import ends. Collections become collections, categories their
  sub-collections. Docs sites have no languages: pick the one the articles are written in.
- **What changes on the way.** Article HTML becomes Markdown. Images are downloaded, stored as the
  center's images and rewritten; one that cannot be fetched stays a link. Links between imported
  articles point to their new pages.
- **Restricted articles.** A Zendesk article only a user segment may read, and an article of a private
  Help Scout Docs collection, are created as [internal articles](#internal-articles), so publishing the
  drafts in bulk does not put them on the web. The import counts them.
- **Run it again.** An article imported before updates its draft and is never duplicated. A draft you
  edited in Yuva since is kept unless you ask to overwrite it. Who can read an article stays as you set
  it, also when the source changes later.
- **Redirects.** The import lists each old URL with its new URL (download it as CSV). Setting up
  the redirects at the old address is up to you, and a new URL answers `404` until you publish the
  article. Internal articles are left out of the list.

Start it with `POST /v1/help-centers/{id}/imports` (scope `help:write`); an assistant can start a
Zendesk import and follow it with the `import_help_articles` and `get_help_import` tools.

## API

All of it is under `/v1/help-centers` with the tag `help` in the [API reference](headless.md).

| Scope | Allows |
|---|---|
| `help:read` | Centers, collections, articles with drafts and revisions, search, report. Given to keys made without named scopes. |
| `help:write` | Create and change collections and articles, save drafts, upload images. Given to keys made without named scopes. |
| `help:publish` | Publish, unpublish, and delete published articles or change who can read them (with `help:write`). Never implied: name it. |

A key limited to inboxes sees only the centers of those inboxes; any other center answers `404`.
Existing keys gain none of these scopes.
