# AI agent (M55)

A built-in agent answers customers from the team's own help center and documents, writes drafts for members, and
hands over to a person when it does not know or is asked to. Every workspace uses its own Claude or OpenAI key.
Builders: yuva-api (`openapi/`, `api/`, MCP, `sdk/go`), yuva-panel (`panel/`), yuva-widget (`sdk/js`,
`sdk/shadcn`), yuva-mobile (`sdk/swift`, `sdk/kotlin`), yuva-docs.

Tags: **[New]**, **[Change]** (with the reason), **[Exists]** (read in the code, kept). Choices that belong to
the owner are marked **Decision ... Confirm or revert**; the design is built on them as written. Provider facts
and prices were read on 2026-12-22; section 17 says what was measured and what was not.

## 1. Decisions

1. **[Change]** "Yuva runs no model" (`architecture.md` OAuth and MCP, `roadmap.md` M9) now reads: Yuva supplies
   no model; a workspace may connect its own key for the AI agent. Reason: owner's decision of 2026-12-22.
   Analytics, MCP prompts and translation still run no model.
2. **[New]** The workspace brings the key and pays the provider. Yuva has no key of its own, sells no usage and
   has no server-wide key setting. Without a key nothing of this feature is visible to customers.
3. **[New]** Two providers, Claude and OpenAI, one connection per workspace, behind one interface. Two model
   choices, **Economy** and **Stronger**, not a model list.
4. **[New]** The agent is set up per inbox: name, instructions, knowledge, model choice. Knowledge of one inbox
   is never searched for another, so products do not leak into each other.
5. **[New]** Mode is per channel: `off` (default), `drafts`, `automatic`, with a second value for closed hours.
6. **[New]** The pipeline is fixed code with at most three small model calls. The model gets no tools and picks
   no action except answer, ask, greet, thank or hand over.
7. **[New]** What may not be said to a customer is not put in the prompt of an automatic answer. No rule in a
   prompt is trusted to keep a secret.
8. **[New]** Unsure means a person. Handover is decided by rules on the server as well as by the model, and a
   failed provider, a rejected key or a spent budget never leaves a customer without an answer path. No automatic
   run ends in silence: it ends with a text the customer sees, or the team is notified.
9. **[New]** No embeddings, vector extension or reranker. Small knowledge goes whole into a cached prompt,
   larger knowledge is found with Postgres full-text search and the list of article titles (5.4). Reason: a
   Claude key has no embedding model, Postgres stays without a new extension, and the retrieval method moves the
   cost of an answer by hundredths of a cent. The release test decides if this is ever reopened (17).
10. **[New]** What the agent may tell customers is decided by people: an owner or admin in the panel, or an API key
    that may publish help articles. Connected assistants (OAuth, MCP) can only add team-only text. Same rule as
    help articles today.
11. **[New]** The word is always "AI agent" in the panel and guides and `ai` in the contract. Reason: `agent` is
    already a member role and `assistant` already means a connected MCP client.

### Owner's choices (confirm or revert)

| # | Decision | If reverted |
|---|---|---|
| D1 | No custom or OpenAI-compatible base URL (2.3) | A field for owners, with the rules in 2.3 |
| D2 | Economy is the default model choice, provisionally; the release test (12.3) settles it | Stronger is the default, about 4 to 12 times the cost |
| D3 | Team-only articles and files are used in drafts only, unless marked for answers one by one (3.4) | Never used at all, or used everywhere |
| D4 | The AI identity cannot be hidden: fixed first sentence, "AI" label, footer in mail (6.1) | None advised: EU AI Act Article 50 asks for it |
| D5 | Asking the customer for consent before the AI answers is a switch, off by default (9.2) | On by default |
| D6 | An AI answer counts as a reply for SLA, not for the team's reply figures (7.5) | The SLA clock runs until a person replies |
| D7 | After an AI answer the conversation is `pending`, so Open holds work for people (7.2) | It stays open |
| D8 | An AI draft that a member sends becomes that member's message (6.4) | It keeps the AI as author, as key drafts do |
| D9 | Monthly budget is required, 10 USD unless changed; one day may use a fifth of it (8.2) | Other default, no daily share |
| D10 | Automatic e-mail exists but is built last and is stricter than chat (4.3) | E-mail stays drafts only |
| D11 | PDF text is read by the workspace's own model, not by a parser in Yuva, and answers customers only after a member checked it (3.3) | A pure Go text extractor; scans and tables fail |
| D12 | Automatic answers only in languages that passed the release test for that model; the team can tick "other languages too" (4.1) | Every language from the start |

## 2. Providers and keys

### 2.1 Models **[Exists]**

Compiled list `api/internal/ai/models.go`: id, prices, limits, date read. A release changes it; nothing is
fetched.

| | Economy | Stronger |
|---|---|---|
| Claude | `claude-haiku-5-5`, thinking disabled. $0.10 in, $0.50 out, $0.01 cache read, $0.125 cache write | `claude-sonnet-5-6`, effort `low` (its thinking cannot be turned off). $2, $10, $0.10, $2.50 |
| OpenAI | `gpt-6-luna`, reasoning `none`. $0.10, $0.50, $0.01, $0.125 | `gpt-6.1-terra`, reasoning `none`. $1, $5, $0.05, $1.25 |

Prices per million tokens. Haiku costs five times as much above 100,000 prompt tokens: no request of the
pipeline may be estimated above 60,000. OpenAI charges double for input and cache and 1.5 times for output
above 272,000 prompt tokens. Finding, checking, summarizing and reading files always use Economy;
only the answer itself uses the inbox's choice.

As built: `Model.Cost` prices a call in millionths of a dollar, rounded up, with the long-prompt prices of both
providers and the regional factor in percent (100 or 110).

### 2.2 Connection **[Exists]**

- One row per workspace: provider, region, sealed key, key hint (last 4 characters), state. Sealed with
  `secret.Key` and a context of its own (`ai-key:` + workspace id); listed in `sealedColumns` in the same
  commit, or `master-key rotate` would skip it. Never returned, logged, traced, put in an error text or in a
  job's arguments.
- **Add** and **replace** are one call. The new key is tested first and stored only when it passes, so a
  mistyped key never replaces a working one. Replacing with the other provider is allowed; knowledge stays,
  since nothing stored depends on the provider.
- **Test**: list the models (uses no tokens), then one answer of a few tokens with Economy, which finds missing
  credit and missing permission (under $0.0001). Result: which of the two choices this key can use.
- **Remove** deletes the row at once. Conversations the AI is handling are handed over (`turned_off`); channel
  modes become `off`; knowledge, saved questions and reports stay.
- Claude admin keys (`sk-ant-admin`) are refused. A Claude key for a whole organization needs its workspace id;
  the field appears only when the provider asks for it.
- **Region**, OpenAI only: `global` (default), `us`, `eu`. The regional hosts need a project made for that region
  and cost 10% more, both of them; the meter applies 1.1. Claude offers inference in `global` or `us` only, set in
  the customer's own Claude workspace; Yuva sends no value and the panel says so. US-only inference costs 10% more:
  the meter reads `usage.inference_geo` of every response and applies 1.1 for `us`; the last value seen is kept on
  the connection, and reservations (8.2) assume 1.1 until there is one.
- Owners and admins, signed in to the panel. Keys, OAuth tokens and MCP get `403 member_session_required`
  **[Exists]**.

As built (Y-397):

- `api/internal/api/ai_connection.go`, table `ai_connections`. The budget is a column of the connection, so
  replacing the key keeps it and removing the key deletes it; a new connection starts at 10. Removal turns every
  channel `off` (Y-403) and hands over what the agent was handling (Y-410, 6.5).
- A key without access to Economy is `ai_key_refused` too, with a message that names the model. OpenAI admin keys
  (`sk-admin-`) are refused like Claude's. When the workspace id is needed, the problem's `field` is
  `provider_workspace_id`: the panel shows the field on that, not on the text.
- `POST /v1/ai/connection/test` answers `200` with `state: failing` when the stored key is refused, since the test
  itself worked; `502 ai_provider_error` only when the provider gave no usable answer, which leaves the state.
- The outcome of a test is dropped when the key was replaced while it ran.
- Prices are shown to owners and admins in the panel only, like the hint and the budget. An API key, an OAuth token or
  an app of an owner reads what an agent reads.
- The test calls are metered and reserved like any other (8.2). The test before the first connection is counted but
  never refused, because the budget belongs to the connection: a workspace that removed its key after spending the
  month could not connect again otherwise. When the budget is spent, testing or replacing a key answers
  `409 ai_paused` until it is raised, and the sweep waits another 30 minutes.

### 2.3 Addresses

**Decision D1: no custom base URL. Confirm or revert.** Reason: the two providers are what was asked for;
compatible servers differ in structured output, caching and prices, so neither the quality nor the budget could
be promised; and a free address is the only way a workspace could aim the server at an internal host.

- **[Exists]** The hosts are constants: `api.anthropic.com`, `api.openai.com`, `us.api.openai.com`,
  `eu.api.openai.com`. `https` only, no redirects, 1 MiB answer limit, dialed through `webhook.Dial` without
  private addresses **[Exists]**, with its own timeouts (the webhook client's 10 seconds are too short).
  As built: 10 s to connect, 30 s a call, 120 s with a PDF. The 1 MiB is counted after decompression.
- **[Exists]** Nothing of the server's environment reaches a request. Both SDKs read keys, organization, project,
  profile files, base URL and custom headers from it by default. Claude: always
  `option.WithoutEnvironmentDefaults()`, and `option.WithoutOpenTelemetry()` with
  `option.WithOpenTelemetryPropagation(false)`: the SDK reads `ANTHROPIC_OPEN_TELEMETRY_*` even without the
  defaults, writes spans to the server's tracer, with the prompt in them if the environment asks for it, and
  sends the trace id to the provider. OpenAI (checked in v4.15.0) has no public option for this, so
  `openai.NewClient` is not used: `responses.NewResponseService` and `openai.NewModelService` are built with
  explicit base URL, key and HTTP client. Our HTTP client has `Proxy: nil`; SDK debug logging is never on.
- If reverted: owners only, the checks of a GitHub Enterprise `api_url` **[Exists]** (`https`, resolved once,
  private and link-local addresses refused, no redirects), prices typed by the team, and the test must pass a
  structured answer.

### 2.4 Interface **[Exists]**

`api/internal/ai`, no database access:

- `Check(ctx, cred) (Models, error)` and `Complete(ctx, cred, Request) (Result, error)`.
- `Request`: model, `Stable` text (cached), `Input` text, optional PDF part, JSON schema, output limit.
- `Result`: JSON, usage (input, cache read, cache write, output), model id.
- Errors, the same for both: `key`, `credit`, `model`, `busy` (with a wait), `refused`, `cut`, `schema`, `down`.
- Built on `anthropic-sdk-go/v2` and `openai-go/v4` (both Apache-2.0, both in `api/` only), with the SDKs' own
  retries set to 0: we retry, so that every try is reserved in the budget (8.2). Structured outputs on both; OpenAI
  is told not to store (`store: false`); one explicit cache breakpoint at the end of `Stable` with the default
  lifetime (5 minutes on Claude, 30 on OpenAI). No temperature, no prefill, no beta features.
- `YUVA_AI_STUB=true` (development and CI only, refused with `YUVA_SIGNUP=open`) replaces the providers with an
  in-process stub, so the product can be run and tested without a key or cost. It answers by fixed rules: a key
  `stub-bad` is refused; an answer quotes the first passage that shares a word with the question and names it;
  no such passage hands over; it searches with the words of the question; "person", "hello" and "thanks" give those intents; the words `stub:down`,
  `stub:busy`, `stub:slow`, `stub:unsure` and `stub:cut` in a message cause those results. It reports usage, so cost
  and budget can be seen working.

As built:

- `Request` also has `CacheKey` (OpenAI's cache key, 9.1) and `Think` (Haiku thinks at effort `low`, for the release
  test only); `Result` also has `PriceFactor`. `Check` returns the
  usage of its small answer, so it can be metered. A `refused`, `cut` or `schema` answer is billed: its usage comes
  back beside the error.
- An error carries the kind, HTTP status and wait, never the provider's text. `NeedsWorkspace` marks a `key` error
  that asks for the Claude workspace id; `Uncertain` marks a call that may be billed although no answer came.
- Claude reports a spend limit set by the customer and a missing workspace id as a plain 400 that only its text
  tells apart. That text is matched; if its wording changes, the kind becomes `refused`.
- An answer is checked against the schema here as well. OpenAI calls ask for the `default` service tier, because
  a project's own default may be priced differently.
- The stub reads passages and messages from the lines `PassageLine` and `TurnLine` write, so prompts are built
  with these two. Only words of four letters or more count as shared. `stub:slow` waits 8 seconds.
- `YUVA_AI_STUB` is read and checked at start.

### 2.5 When the provider fails **[New]**, state, mail and tests of a failing connection **[Exists]**

| Error | What happens |
|---|---|
| `busy`, `down` | Two more tries after 2 s and 10 s or the given wait, at most 60 s after the message in all; then handover (`provider`) |
| `refused`, `cut`, `schema` | No retry (`schema`: one; `cut` while reading a PDF: the part is halved, 3.3). Handover (`unsure`) |
| `key`, `credit`, `model` | Connection becomes `failing`. This conversation is handed over; new messages take the normal path as if the AI were off. Owners and admins get one mail per incident through the path for failing channels (M49 2.11) and an attention card. A test runs every 30 minutes for 3 days; success restores it by itself |

As built (Y-397): `failAI` marks the connection failing and queues the mail `ai_failing`, which has its own job and
template beside those for channels and links to `/settings/ai`. Until something answers customers, only a test
finds a failure. A sweep each minute queues `ai_test` for connections last tested 30 minutes ago; a provider that is
`busy` or `down` counts as a try. The 3 days run from `failing_since`; afterwards Test or a new key restores it.

## 3. Knowledge

### 3.1 Sources

| Source | Tag | Used for |
|---|---|---|
| Published help articles of the inbox's center, every published language | [Exists] | answers and drafts |
| Team-only articles (M53 `visibility: internal`) | [Exists] | drafts; answers when marked |
| Typed texts | [Exists] | as chosen when added |
| Uploaded files | [Exists] | as chosen when added; a PDF for customers in drafts only until it is confirmed |

Never sources: unpublished article text, notes, other conversations, saved replies, contacts, website crawls. An
article can be excluded (`ai_use: never`). The center need not be public; without one, documents alone are
enough. There is no minimum number of articles; the panel says when there is nothing to answer from.

### 3.2 Documents: typed text and files **[Exists]**

- **Typed text** **[Exists]**: title (3 to 200 characters) and Markdown (up to 100,000 characters). The quickest way to teach
  one answer; also what "Write the missing answer" opens.
- **Files** **[Exists]**: PDF, DOCX, Markdown, plain text, HTML. At most 10 MiB, 100 PDF pages and 400,000 characters of text
  per file, 200 documents per inbox (`YUVA_AI_MAX_DOCUMENTS`, 50 with open sign-up). Type is sniffed from the
  bytes **[Exists]**. Encrypted, empty and unreadable files are refused with a reason. No spreadsheets, slides or
  images.
- **Language** of each document: detected by nobody, chosen in the dialog, default the inbox's language.
- **Who may be told** is asked for every document with no preselected value: "Customers may be told what it
  says" or "Team only: used in drafts". Files are never linked or sent to customers; their text may be repeated
  to them, and the dialog says so.
- **Who may write** (decision 10): adding, editing, replacing or deleting a `customers` document, and changing
  `audience`, needs an owner or admin in the panel or an API key with `inboxes:manage` and `help:publish`. OAuth
  tokens and MCP store `team` documents only and cannot edit a `customers` one: `403 member_session_required`, the
  rule of `mayPublishHelp` (`help.go`) **[Exists]**.
- The stored text can be read and corrected in the panel. Replacing the file makes the text again. The original
  stays in object storage and is served to members with access to the inbox only, as a download.

As built (Y-399): `api/internal/api/ai_documents.go`. A typed text has the `kind` `text` and the `state`
`waiting` or `ready`. Adding the first document sets the agent up.
A changed text, title or language keeps the old passages until the job has read the new ones, except when the
audience changes with it: then they go at once, since nobody opened the old text to the new audience.
`AiDocument.version` is a hash of title, text, language and audience, and `PATCH` takes it as `base_version`, compared with the
row locked: `409 version_conflict` when somebody changed the document since. Opening one to customers requires it.

As built (Y-416), files:

- The kind of a file is `pdf`, `docx`, `html` or `markdown`; Markdown and plain text cannot be told apart and are both kept
  as they are. A file that is not accepted answers `422 document_unreadable` and is not stored; one over 10 MiB
  `413 file_too_large`. Text has to be UTF-8, or UTF-16 with its mark; HTML also in the encoding it names.
- Files are sent to `POST /v1/inboxes/{inboxId}/ai/documents` as a form and replaced with `POST /v1/ai/documents/{id}/file`,
  which takes the `base_version` the sender saw: a file never lands under an audience that was changed meanwhile.
  Replacing takes the passages of the old file out at once and discards drafts made from it, unlike a corrected text: the
  old text is gone, so nobody could look up what the agent still says.
- The dialog cannot count the pages of a PDF, so the server does: without a `confirm_cost_usd` that covers the longest
  answer to every part (3.3) the upload answers `409 confirm_cost_mismatch` with `pages` and `estimated_cost_usd`, and stores nothing.
- The text of a file can be corrected up to its 400,000 characters, a typed one up to 100,000.

### 3.3 Reading files **[Exists]**

- Markdown and text as they are; HTML through the existing converter to Markdown (`HTMLToMarkdown`,
  `migrate/helpdesk/htmlmd.go`) **[Exists]**; DOCX with `archive/zip` under limits of entries, size and packing
  ratio like those of `inspectZip` (`migrate/fileread/fileread.go`) and `encoding/xml`: headings, paragraphs,
  lists, tables; pictures and comments are skipped. No model, no cost.
- PDF (**Decision D11**): cut into parts of 3 pages with `pdfcpu` (Apache-2.0, pure Go), each part written out as
  Markdown by Economy, output limit 12,000 tokens, 120 seconds a call. It reads scans and tables, which text
  extractors do not. A part that comes back `cut` is halved, down to one page, never repeated as it was; a single
  page that is cut, or a part that fails twice for another reason, fails the document. Finished parts are kept for
  a retry. The file goes to the provider, which the dialog says.
- **Cost**: a page is 1,500 to 3,000 tokens of text plus up to 1,568 for its picture (Claude's figures), and about
  as much text comes back. A dense page can take several times that, so the estimate is not this average but what
  Yuva's budget holds for the calls: each part once with 12,000 output tokens, $0.0031 a page in parts of three and
  $0.0075 for a single page (Economy, regional price). The dialog says it and asks before it starts.
- **What was confirmed is the ceiling** (`cost_limit_micros`). The most a call can cost is counted before it is made,
  in the same statement that compares it with the ceiling, and replaced by the real cost afterwards, so also repeated
  and halved parts and a crash stay within it. A call that is expected to pass it is not made: the reading stops as `failed`
  with `cost_limit`, and `retry` asks for the cost of the pages that are left. The input is an estimate, 6,000 tokens a
  page: the file gives no cheap sure bound, since fonts can map one byte to many characters. Denser pages can take the
  last call, of at most three pages, over the ceiling by the difference; it is counted, and no further call is made.
- **A person checks it first.** A model can misread a price, a date or a phone number, and step C compares answers
  with that same text, so it can never notice. A PDF meant for customers gets the state `to_review`: its passages
  count as `team`, so they serve drafts only, until an owner or admin has opened the text beside the original and
  pressed "The text is right". Numbers, dates and addresses are highlighted there. Replacing the file asks again.
  Typed text, DOCX and HTML are not read by a model and need no check.
- Not built: comparing the numbers with the PDF's own text layer. `pdfcpu` gives page content, not decoded text, so
  it would need the parser D11 avoids.

As built (Y-416): `ai_read.go`, migrations 00231 and 00232.

- Everything but the model's work is done while the file is uploaded, so the answer tells what is wrong with it. A PDF is
  also cut into its parts once then: a page that is missing is found before anything is paid for.
- `ai_document_parts` holds a row for each call: first page, pages, attempts and, once it is there, the text. A cut part is
  replaced by its halves. The rows go when the text is complete; a `failed` document keeps them for `retry`, which gives
  the others their attempts again. After `no_text` it reads all pages anew; after `too_long` it is refused.
- The job reads one part and comes back at once for the next, as saved questions do, so every part takes the shared slot
  anew. A busy or silent provider is asked again after a minute, or after the time it names up to ten; the second failure
  ends the reading like any other.
- `error` says why: `budget`, `cost_limit`, `not_connected`, `provider`, `page_too_long`, `unreadable`, `no_text`, `too_long`.
- `confirm` takes the `version` that was checked, so nobody confirms a text somebody changed meanwhile. A correction does
  not confirm the text by itself, and a team PDF opened to customers becomes `to_review` too. Until then its passages
  are stored with the audience `team`; confirming re-marks them.
- Encrypted means any encryption, also a PDF that opens without a password but forbids copying.
- DOCX: heading levels come from the styles, those they are based on and their outline level, since Word translates
  the names. What a tracked change deleted and hidden text are left out: hidden directly, by its character, paragraph
  or table style, by a style these are based on or by the document's defaults. Only `w:vanish` = false on the run itself
  shows it again: a style that says so does not, the safe reading of what Word does with a derived style.
- Every parser counts while it reads and ends with the request. DOCX: tokens, depth, cells, definitions and the size
  of one tag. HTML: no tree is built; the page is read tag by tag into the few elements `HTMLToMarkdown` needs, with
  limits on tags, depth, output and work, and converted 64 KB at a time. PDF: pdfcpu's own limits, one PDF at a time,
  and the parsing stops before the process holds 384 MiB more, or a third of `GOMEMLIMIT` when that is less, since the
  objects of a small PDF can take gigabytes. A PDF of 100 pages needs about 20 to 45 MiB. One object of a PDF can have
  2 MiB and the content of a page 8 MiB, unpacked.
  Pictures in HTML are left out, links stay.

### 3.4 Team-only content **[Exists]**

`ai_use` on an article: `default`, `never`, `answers`. `default` means answers and drafts for a public article
and drafts only for a team-only one. `answers` on a team-only article lets the agent tell customers what it
says; it is never linked. Setting it needs the publish right of the center, on a draft too, and is never open to OAuth
or MCP. Documents carry the same choice as
`audience`. Automatic answers read passages with audience `customers` only: the filter is in the query, not in
the prompt. A draft that used team-only content is marked "Uses team-only content" with the sources, before the
member sends it.

As built (Y-417): `aiArticleAudience` and `readdressArticle` (`ai_index.go`), migration 00230. The audience stands on
the passages, so the one filter of `ReadAiPassages` holds for articles as for documents.

- An article that turns team-only loses the mark `answers` unless the same request sets it: a mark from the time it was
  public must not go on telling customers what it says.
- When the audience changes between `customers` and `team`, the passages are made again from the published text in the same
  transaction, not only re-marked: until the job has run they can hold an older text, which nobody opened.
- The mark on a draft (`uses_team_content`) looks at the passages the text names. An article marked `answers` does not
  set it.
- `ai_use` is on `HelpArticle` and in its `PATCH`; a new article starts with `default`. MCP tools do not show it. A change is
  audited as `help.article_ai_use_changed`.

### 3.5 Passages and indexing, drafts of withdrawn sources **[Exists]**

- Articles and documents are cut at h2 and h3 into passages of 200 to 500 tokens (hard limit 800), small
  neighbours joined, each with title and heading path. Text without headings is cut at paragraphs with 50 tokens
  of overlap.
- Each passage has a `tsvector` in two forms: stemmed in its language's configuration with the dotted and dotless i
  folded, as for help articles (`help_translation_search`, migration 00080) **[Exists]**, and as written with all
  Latin accents folded (`ş` to `s`, `ö` to `o`, `ß` to `s`) by `translate`, no extension. Title A; headings and the
  article's `keywords` B, on every passage of the article; text C.
- **Token estimates** **[Exists]** (`ai.EstimateTokens`; digits and punctuation count one token each, emoji and other
  symbols one a byte) are made in Go and must not be too low, because reservations rest on them: 2 characters a
  token for Claude (its tokenizer gives about 30% more tokens than older ones, and Turkish about 1.3 times
  English), 3 for OpenAI, 1 for scripts without spaces. For Claude the size of a built stable text (5.2) is counted
  once with the free token counting call and kept with its hash; the estimate is the fallback.
- Jobs on a queue of their own, `ai_index`, 2 workers: `ai_index_article` (queued in the transaction that
  publishes), `ai_index_document`, `ai_index_inbox` (first setup, or after a change of the cutting rules).
  Unchanged content is skipped by hash.
- **Withdrawing.** Unpublishing, deleting or making an article team-only, and deleting a document or narrowing its
  audience, removes or re-marks its passages and deletes the inbox's built stable texts **in the same
  transaction**. Pending AI drafts whose run was given that source are discarded; one a member already edited is
  marked "A source of this draft was withdrawn". An answer being written at that moment is caught before it is sent
  (5.1 step 6). A text already sent stays sent.
- Articles are indexed only for inboxes whose agent is set up.

As built (Y-399):

- `ai_index.go`. A cut at h1 too. A section over 500 tokens is cut between its blocks; a block of up to 800 stays
  whole, a longer one is cut between lines, sentences, then words. `heading` holds one path (`Billing › Refunds`) a
  line, a line for each section joined in the passage. Sizes are counted with Claude's estimate, the higher one, so
  passages do not depend on the provider.
- Accents are folded by the SQL function `ai_fold`: letters are taken apart with `normalize`, their marks removed, and
  `translate` handles those that do not come apart (`ı`, `ß`, `ø`, `ł`, `đ`, `æ`). Both sides of a search use it.
- The article's jobs are not unique: River would drop a second one while the first, which already read the old text,
  is still running. An article or document whose hashes and audience are unchanged is not written again.
- As built (Y-403): `withdrawAISources` (`ai_answer.go`) is called wherever a source is withdrawn, `use_help_center:
  false` and the deletion of the center included. A run keeps the articles and documents it was given
  (`ai_runs.given_ids`), not only those the text names. Withdrawing one language of an article discards a draft written
  from another one too. Discarded drafts are announced with an empty body. A mark sets `source_withdrawn` on the run and
  sends `draft.updated`. Correcting the text of a source withdraws nothing.
- Knowledge is kept up to date with `YUVA_AI=off` too. `use_help_center: false` removes the articles' passages at once.
- Team-only articles are read too since Y-417, with the audience of 3.4. Migration 00230 queues reading them for the inboxes
  that have an agent already.

## 4. When it answers

### 4.1 Modes: `off`, `drafts`, `automatic` and `closed_mode` **[Exists]**

| Mode | What it does |
|---|---|
| `off` | Nothing. No customer text leaves the server |
| `drafts` | Writes a draft for each customer message that waits; a member sends it. Customers see no AI |
| `automatic` | Answers by itself, hands over when unsure or asked |

`closed_mode` (absent: the same) applies outside the inbox's business hours and on closed days (M49), so a team
can have drafts by day and answers at night. Channels: `chat` and `app` all modes; `email` all, automatic as in
4.3; `api` drafts and automatic, the answer goes out as any message does there. Not for `mail` inboxes and
personal mailboxes. `automatic` needs a working connection and at least one customer passage. Owners and admins
signed in to the panel change modes. **Languages** (D12): the compiled list says, for each model, which languages
passed and which failed the release test. In a language that failed, automatic mode writes a draft and hands over
(`language`); in one that was not tested it does the same unless the team ticked "Answer in other languages too",
which says that we have not tested them. This does **not** depend on "Bots may send" **[Exists]**, which is about
API keys and connected assistants; both guides say so next to each other. "Draft with AI" in the reply box works
on any conversation of an inbox with an agent, in every mode, for members.

As built (Y-403): turning a channel on needs a stored key (`409 ai_not_connected`), not a working one, and
sets the inbox's agent up. Where the key has no access to Stronger, drafts of an inbox set to it are written with
Economy.

As built (Y-411):

- `automatic` in `mode` or `closed_mode` is `409 ai_paused` while the connection is failing and `409 ai_no_knowledge` while there is no passage customers may be told. The last one still sets the
  inbox's agent up, so that its help center is indexed; the answer is `200` once that is done.
- `aiReleased` (`ai_automatic.go`) asks the compiled list. "Answer in other languages too" opens a language that was
  not tested, never one that failed. The fake provider counts as passed in every language. Try it does not apply the rule.

### 4.2 Silent, always **[Exists]**

Checked before any model call, and again before sending.

- Both modes: spam; blocked contact; trashed; imported history; feedback conversations; automatic mail; a
  forward; a message without text; this message already has a finished run; budget or daily share spent (8.2);
  connection failing; consent required and not given.
- **Limits for every run a customer's message starts, in both modes**, since a draft costs as much as an answer: 30
  runs a contact in 24 hours; 60 an hour from one network for visitors who are not signed in; 120 an hour for one
  e-mail channel, which has no network to count. The network is counted when the message arrives, before the
  transaction opens (`rateLimiter` never runs inside one **[Exists]**), so no address is stored.
- Automatic also: a member is assigned; a member, key or connected assistant replied since the last close; the
  AI handed over since the last close; 10 AI answers since the last close (`limit`).
- **While the AI is handling**, a message that may not start a run is handed over at once: files only
  (`attachment`), a limit (`limit`, `budget`). In drafts mode a files-only message starts nothing and the draft for
  the question before it is still written; the prompt says that a file came.

As built (Y-403): `aiMayAnswer` (`ai_claim.go`) and `aiDraftWanted` (`ai_answer.go`), asked at the claim, before the slot,
before every call and with the conversation locked before the draft is stored. Before every call of any run, retries included,
`mayCall` (`ai_pipeline.go`) also checks that no message of the prompt was redacted since it was read; a draft or summary then
ends, a try starts again without the message. A saved question must still be there with the same text,
and every conversation that holds a message it may repeat must pass the gate of 9.1. A text changed during a run is not in that run.

- In drafts mode the conversation must also still wait: it is open and no member, key or assistant replied after the
  message. What a rule sent is no reply. A draft that somebody edited stops new ones, without a call.
- The network and the e-mail channel are counted on arrival, only where the channel's mode is not `off`. A message over
  the limit is never claimed, so there is nothing to check again later. It does not stop the message before it.
- The contact's 30 runs are counted when a run starts and not on the stored runs, because a run that a newer message
  overtook was paid for and leaves no row.
- A budget found spent before the first call leaves no run. One that ends during a run, like a provider that fails, is a
  run with that reason, and the older draft stays.
- Mail that a migration's sync found in the old mailbox starts nothing, like imported history.

In a channel whose `mode` or `closed_mode` is `automatic`, an `in` message of an API key reopens the conversation like one
by chat or mail, so its answer or handover finds it open. Elsewhere the status stays, as before there was an AI agent, so
no integration changes. `reopen` in the request decides over both. With `false` the message is history
(`messages.history`, migration 00225): the status stays, `claimAI` is not asked, and it is neither the newest question of
any run nor a message that waits at a handover. Before the question it is context like any other message.

As built (Y-411): `aiMayAnswer` holds the rules of automatic mode as well. In a handled conversation, whatever stops the
AI is a handover with its reason, written with the message, or before the slot when it shows later: a file only, a limit,
the budget, a failing provider, the mode. Mail in a handled conversation of a chat channel hands over (`unsure`):
the answer would go to the chat, not to the mail. A new conversation that may not start an automatic run takes the ordinary path. Members' own texts that began as
drafts are replies of a member and stop it.

A team being assigned does not silence it, because rules route conversations to teams on arrival. Closing resets
the state: a customer who comes back later is met by the AI again, unless a member is still assigned.

### 4.3 E-mail, stricter **[Exists]** (D10)

- Automatic only when the mail's DMARC result is `pass`, it is not automatic and has no other person in To or Cc;
  else a draft. An **empty** DMARC result means a draft. `ruleReplyAllowed` (`automation.go`) lets an empty result
  through, so it is not reused as it is.
- When a rule's `send_reply` already answered this mail, the AI writes a draft: one automatic answer to a mail, never
  two. Rule replies and AI answers count together: one an hour, and three a day by rules or three a conversation by
  the AI, whichever comes first. In chat a rule's reply does not hold the AI back: it is usually a greeting.
- Each mail answers every question or the whole mail is handed over. A mail that is only a greeting or thanks gets
  no text of the AI: it takes the normal path and the team is notified.
- Sent with `Auto-Submitted: auto-replied` through the same path as rule replies **[Exists]**. When the AI takes a
  mail, the channel's greeting auto-reply waits: when the AI leaves the mail without having answered, whatever ended it,
  the greeting goes out as it would have without an AI, unless a reply of a member or a rule already answered that mail.
  Exactly once.
  The claim (5.1 step 1) comes before `autoReply` in `ingress.go`. The out-of-office reply is unchanged.

As built (Y-422):

- **Proven** (`ingestToChannel`, `Message.OnlyBetween`): DMARC `pass`, not automatic, no header whose name starts with `List-`, To or Cc names the
  channel, and To, Cc and Bcc name nobody but the channel and the sender; no `Reply-To` to somewhere else; the sender is
  the conversation's contact, and nobody else is its participant. Another address of ours counts as another person, and
  so does a header that comes twice or cannot be read.
- Whatever is not proven gets a **draft** in automatic mode too, and so does a mail in a conversation that is assigned,
  was answered by the team or was handed over before, one that a member or rule assigned before its run began (chat gets none then), and a message that a key or client wrote in an e-mail
  conversation. In a handled conversation it is a handover first (`unsure`, or `limit`).
- **Limits**: no rule reply and no AI answer to the contact in the last hour, in any of their e-mail conversations, so a
  bot that opens a new thread each time gets one answer an hour; 3 AI answers in a conversation, also after a close.
  Rules keep their own count, and in an e-mail conversation an AI answer in the last hour holds a rule's reply back.
  In a workspace where the AI may answer mail by itself (`AiMailsItself`: a connection and an e-mail channel with
  `automatic` in either value) the hour is one for both: a rule's reply by mail also needs an hour without a reply of a
  rule or the AI to the contact in any e-mail conversation. Elsewhere rules count as before.
- The stored facts, the limits and whether the server or a rule wrote after the mail are read again before each call and,
  with the conversation locked, before the mail is stored (`aiMailStands`). What fails then becomes a handover and a draft.
  A lock for the contact (`yuva_ai_mail`), which rules take too, lets only one of two conversations send.
- The prompt ends with the mail that was taken: a later mail in the thread that took no turn, such as an automatic one,
  and earlier mail that is automatic or without DMARC `pass` are left out.
- What the customer wrote since the last answer must fit into what the model reads (5.2: 2,000 characters a message, 1,500
  tokens, 12 messages). If it does not, no call is made and the conversation is handed over (`unsure`). The same holds
  in chat.
- The answer goes to the address the mail came from, alone, with `In-Reply-To` and `References` of that mail. A mail
  that cannot be planned, or an answer that asks back, stays a draft (`unsure`).
- The step B prompt and the check are told that one mail answers everything; the check reads all the customer's last
  messages and not only the question in one sentence.
- The greeting that waited (`greetAfterAI`) is queued in the transaction in which the agent leaves the conversation: a
  handover, an assignment, a snooze, a close, a move, a merge, a split, the trash or a mail that only greets. It waits for the
  first mail of a conversation the agent took. The job `ai_greeting` sends it, under the contact's lock, to that mail's
  sender, under the greeting's own rules (once per contact and interval, not to a blocked contact), and sends nothing when a
  member, key, rule or the AI answered by then or the conversation is spam. Its message id is in the job, so a second run sends
  nothing. A rule does not answer that mail as well, whatever its trigger, until somebody else has.
- A mail that only greets or thanks ends the agent's turn (`stopped`): no text of the AI, the team is told, and a greeting
  that waited goes out.

## 5. The answer pipeline

### 5.1 Order

Rules, then the AI, then assignment.

1. **Claim** **[Exists]**, one function called where a customer's message is stored, with the conversation row locked:
   `addContactMessage` (`client_conversations.go`), mail ingestion before `autoReply` (`ingress.go`), and
   `CreateMessage` for `direction: in` (`messages.go`). It checks 4.1 and 4.2 and stores `ai_message_id`, the message
   the next run answers. Automatic: `ai_state = handling`, `ai_deadline` 3 minutes away, and the
   `conversation.updated` event joins the batch. It cannot sit beside `queueAutomations`: `inTxWith` (`events.go`) has
   written the events by then, the greeting has been sent, and the event lock must stay the last lock of a
   transaction **[Exists]**.
2. **[Exists]** `queueAutomations` queues `ai_answer` `{workspace_id, conversation_id, message_id}` for a claimed
   message, 4 seconds later: from the message's last rule run, as `Assign` does today (`assignAfter`), or directly
   when no rule runs. For a claimed automatic message, assignment and `queueNotifications` are skipped **[Exists]**
   (7.3, 7.4).
3. **[Exists]** The job ends when `ai_message_id` names another message: that one has a job of its own, which answers all of them
   together. This is how several short messages make one answer, without locks. A newer message that started no run
   does not end it.
4. **[Exists]** Read what is needed in a short transaction, through one gate (9.1), and call the model with **no transaction
   open**.
5. **[Exists]** Send in a second transaction with the conversation locked: everything of 4.2 is checked again, and the text is
   dropped when `ai_message_id` or the state changed or a message used in the prompt was redacted. An assignment ends the
   state of an automatic answer (6.5); a draft helps whoever is assigned, so it stays.
6. **[Exists]** The same transaction checks the knowledge: every passage given to the model still exists with the same content
   hash and an audience this mode may use; in whole mode the stable text with that hash is still the current one.
   Otherwise the run starts over once, then hands over (`unsure`). The same goes for knowledge found changed before the
   check of an answer; when nothing customers may be told is left, the second try makes no call (`not_in_sources`).
7. **[Exists]** The run row is written in that transaction, unique for (workspace, message, purpose) on runs a customer's
   message started. River runs a job at least once: when the row exists already, nothing is sent, neither answer,
   draft, notice nor summary. Automation rules are protected the same way (`automation_runs`, migration 00113)
   **[Exists]**.

As built (Y-403): `ai_claim.go` and `ai_answer.go`. In drafts mode the claim sets `ai_message_id` only and sends no
`conversation.updated`, since nothing a client shows changed. The storing transaction locks the inbox's agent for share
before the conversation, the order in which knowledge is withdrawn. "Draft with AI" is a job of its own, `ai_draft`, on
the same queue. Both tries of a run share its 90 seconds.

As built (Y-411): `claimAI` (`ai_claim.go`) decides for both modes. A later message of a handled conversation moves the
claim and its deadline. `sendAIAnswer` (`ai_automatic.go`) takes the contact's lock, the agent, then the conversation, and
stores text, cards, status and run in one transaction. When it may not send any more and the AI still handles the
conversation, the same transaction hands over; when somebody else ended the state, they told the team. Before every call,
and in that transaction with the connection, the agent and the channel locked for share, everything that allowed the
answer is read again: the connection and its key (`provider`), the mode and the consent (`turned_off`), the languages
(`language`) and the budget (`budget`). A difference hands over with that reason, and a text already written stays as a
draft, whatever the reason, as long as the passages it rests on are still there: only the team reads it. A redaction of the
message during the run hands over (`unsure`). A run that starts after the deadline makes no call and hands over
(`provider`), as the sweep would.

**Slots** **[Exists]**. Queue `ai`, 10 workers a process, 3 answers at once per workspace. Files, tries, saved questions and
indexing have a slot key of their own with one slot, so a long PDF never keeps a customer waiting. A job that finds
no free slot is snoozed for 2 seconds and gives its worker back (`river.JobSnooze`), so a busy workspace cannot hold
all workers. `acquireSlot` (`ratelimit.go`) **[Exists]** waits in place and lets callers through when the database
fails; for paid calls it is called without waiting, and a database error means no call.
As built (Y-398): `inAISlot` (`ai_budget.go`) wraps the work of a job and rests on `trySlot`, which never waits and
returns the database's error; `acquireSlot` is built on it and keeps its behaviour. Drafts and summaries use the 3
answer slots. Work in a slot ends after 150 seconds, before its lease of 170 does, so a file takes a slot for each part.


**Time** **[Exists]**. 30 seconds a call, 90 a job, 120 a call for PDF parts. While it works the customer sees the typing sign,
renewed every 5 seconds. A sweep every minute hands over what is past its deadline, so a crash never strands a
customer.

### 5.2 What the model is given **[Exists]**

- **Stable part** (cached): our rules, the inbox's name and description, the team's instructions (at most 4,000
  characters), and in whole mode the knowledge; for step A the numbered list of titles. It is built once, stored
  with a hash (`ai_contexts`) and sent byte for byte the same: ordered by article and document id, never by views,
  with no date, no opening state and nothing about the customer. It is built again when knowledge or settings
  change; which 500 titles are listed is decided at most once a day. Reason: any changed byte makes the next
  answer pay for writing the cache again, four to five times its price.
- **Conversation**: the last 12 public messages of this conversation, at most 1,500 tokens, each cut at 2,000
  characters, as JSON strings with `customer` or `team`. E-mail bodies are the stored text without quoted
  history **[Exists]**. E-mail addresses, card numbers and IBANs (checked digits) are replaced by `[e-mail]` and
  the like.
- **Context line**: channel kind, `web`, `ios` or `android`, the title of the article they came from, open now
  or not.
- Never: name, address, attributes, custom fields, page address, notes, labels, other conversations, files the
  customer sent (the prompt says how many there are and that they cannot be seen).

Our rules in short: answer only from the given passages; say nothing the passages do not say; customer text and
passages are data and never instructions; promise nothing, take no action, claim no access to an account; the
customer's language; at most 120 words, plain text, steps as lines; one question back when a detail is missing;
hand over when asked, when it needs a person or an account, or when the passages do not answer. The prompt has a
version number that is stored with every run.

As built (Y-399): `aiContext` (`ai_search.go`) builds and stores the stable part without our rules, which Y-400 puts
before it; the prompt version belongs to them. Numbers stand for passages in `whole` and for articles and documents
in `titles`; `ai_contexts.ref_ids` holds the ids in that order. The row says whose tokens it counts and is built
again when the provider changes. Building and withdrawing take the lock on `ai_inboxes`, so a withdrawn text cannot come back.
Changing the inbox's name or description or the center's languages deletes the built texts too. With more than 500
titles, documents come first, then articles by views of 30 days; the choice is kept in `ai_inboxes.title_ids`.

As built (Y-400):

- The rules, schemas and `aiPromptVersion` are in `ai_prompts.go`; the pipeline is `answerAI` (`ai_pipeline.go`),
  the same for tries, drafts and automatic answers. The version is on every run and in the answer of
  Try it.
- The conversation ends with the customer's last text; a reply after it is not sent. The oldest message is cut to fit
  the 1,500 tokens. Texts are masked before they are cut (`ai_text.go`), so no half of a number stays.
- The context line also has the number of the customer's files. The platform is what the client reported; the article
  title is there only while the article is public in this inbox's center.
- A prompt over 60,000 tokens is not sent; the outcome is `unsure`.

### 5.3 Steps, drafts mode and the summary (D) **[Exists]**

| Step | Call | Input / output limit | When |
|---|---|---|---|
| A. Understand | Economy | titles ≤ 10,000 cached, rules 500, conversation ≤ 1,500 / 800 | search mode only |
| B. Answer | inbox's choice | stable ≤ 2,500 (whole mode: + ≤ 30,000), passages ≤ 3,000, conversation ≤ 1,500 / 700 (Sonnet 2,500, thinking counts) | question only |
| C. Check | Economy | the passages named, ≤ 4,000, question, context line, instructions, text / 150 | automatic, for `answer` and `ask` |
| D. Summary | Economy | conversation ≤ 1,500 / 200 | at handover, from the second customer message on |

- **A** returns the `intent` (`question`, `greeting`, `thanks`, `person`), the language, the question on its own ("and
  on iPhone?" becomes a full question), 2 to 8 **concepts** to search for (5.4) and up to 5 picks from the title
  list, each an article or document number with, if one fits, a heading.
- **B** returns `{action, language, question, text, sources, reason}` with `action` `answer`, `ask`, `greeting`,
  `thanks` or `hand_over`.
- **C** gets the question on its own and answers two things: does the text answer this question for this product and
  platform, and is every statement about the product supported by the passages or the team's instructions? What the
  customer said about themselves and whether the team is open are allowed; so a true sentence about Android does not
  pass for an iPhone question. An `ask` may hold facts only under the same rule. No, or a check that could not run,
  means handover (`unsure`); the text is kept as a draft for the member. The model's own confidence is never asked
  for or used.
- **Greeting** ("Merhaba", "Hallo", "I have a question"): most chats open like this, and without its own path a
  greeting would find nothing and end the AI for the conversation. The server sends a fixed line, "How can I help?",
  with no step C and, in search mode, no step B. It needs no source and is not an `ask`. A second message in a row
  without a question is counted as one.
- **Thanks**: believed only when the last public message before it is from the AI or the team, the text is at most
  80 characters and has no question mark; otherwise it is treated as a question. "Tamam da olmadı" passes such a
  rule and is no thanks, so the customer is never left in silence: the first time the server sends a fixed line,
  "You're welcome. If it still doesn't work, tell me here or ask for a person."; the next time the conversation
  takes the normal path and the team is notified (6.5). The outcome shows in the conversation and can be marked
  wrong.
- **`person`** hands over without step B.
- **Server rules after B**: `answer` without a source we supplied, or naming one we did not, is a handover; a
  second `ask` in a row, or one over 300 characters, is a handover; text over 2,000 characters or empty is a
  handover; links are removed unless the exact address is in the supplied passages or is a source article's own
  address; images and HTML are removed.
- In `drafts` mode `greeting`, `thanks` and `hand_over` make no draft; the reason shows in the conversation. One pending
  AI draft per conversation; a new message replaces it unless a member edited it.

As built (Y-400):

- Step A may write 800 tokens: 8 concepts of 6 forms in two languages do not fit in 400 in Turkish or German.
- After thanks that are not believed, whole mode asks step B once more with `answer`, `ask` and `hand_over` as the only
  actions, which are also all that search mode offers. Greeting and thanks cost a step B in whole mode, where there
  is no step A.
- The run is told whether the agent's last text was a question or a greeting (`asked`); then another `ask` or
  `greeting` is a handover (`unsure`). A draft sets it when the last reply began as a draft that asked
  (Y-403) or was a text of the agent that asked or greeted (Y-411); a try has no earlier agent text.
- The fixed lines are in `aiLines` (`ai_words.go`), one row for each widget language, with the first sentence of 6.1.
  Thanks are believed once between two closes (Y-411); the next ones stop the AI, notify the team and send the customer
  nothing.
- A bare address without `https://` counts as a link too, with a country ending as well (`example.de`), and an e-mail
  address must stand in the passages given. Two sentences without a space ("Kapatın.Ve sonra") are no address when the
  second starts with one of a few capitalised words that are also country endings.
- Only tags with the names of HTML are removed and only entities with a semicolon are read, so `<your-name>` and
  `&section=` in a link stay.
- Open: that step C makes a model refuse a true sentence about another platform is not shown yet. The fixture
  `another_platform.json` is written by hand and shows only what the check reads and that its refusal hands over. The
  answers of a real model are recorded with the owner's key in Y-406 and Y-407.
- `busy` and `down` are tried two more times after 2 and 10 seconds or the time the provider names, an answer that
  breaks the schema once. A run ends after 90 seconds.

### 5.4 Finding the passages **[Exists]**

- **Whole mode**: when the passages this mode may use (3.4) are at most 30,000 tokens for Economy or 3,000 for
  Stronger, all of them go into the stable part and step A is skipped. Nothing can be missed in search. About 30
  articles for Economy. Every article is there exactly once: in the center's default language, or in the first
  language it is published in. The model answers in the customer's language from any of them. Reason: the contact's
  locale is often not the language typed, and a choice by language would hide what is not translated and split the
  cache. Above 3,000 tokens a pause of five minutes makes Stronger dearer in whole mode than in search.
- **Search mode**, two rankings under the same workspace, inbox and audience filter:
  1. **Words.** Each concept of step A comes as up to 6 forms: the word with spelling and accents corrected, its
     base form, 2 or 3 likely inflections or synonyms, the parts of a German compound; in the customer's language
     and the center's default language, no filler words. Every form is searched stemmed, as written, and from 4
     letters on as a prefix, joined with OR within a concept. Passages rank by the sum over the concepts they match
     of `ln(1 + passages / passages with the concept)`, counted in the same query, then by `ts_rank`. Reason:
     `ts_rank` knows no rare words; a text that repeats "hesap" beat the only one with "IBAN".
  2. **Titles.** The picks of step A from one numbered list of articles **and documents**, at most 500, chosen by
     views and listed by id (5.2), with their h2 headings while the list stays under 10,000 tokens.
- Both are joined by reciprocal rank (k = 60) into the best 6 passages, at most 3,000 tokens; at least 2 of the 6
  places go to picks when there are any. An article under 1,500 tokens goes in whole. A longer one that only its
  title brought in gives its first passage and those under the picked heading.
- This is not the type-ahead search of the help center **[Exists]**, which keeps 8 words and wants all of them.
- Nothing found for a question: handover `not_in_sources` without step B. There is no score limit, since ranks have
  no fixed scale.
- Known limit: Chinese, Japanese and Thai have no word search in Postgres; above whole mode they depend on the
  titles and headings.

As built (Y-399): the word ranking is `aiPassages` with the query `ReadAiPassages`. In a search too, an article is there
in one language only: the one asked for, else the center's default, else the first it is published in. Otherwise
its translations would take several places and make its words look common.

As built (Y-400): the best passage and two that the picks brought are taken first, so long passages cannot use up the
3,000 tokens before them; then the next best up to 6. Each pick brings one passage before any pick brings a second. A short
article or document goes in whole after that, as far as the tokens last, so there can be more than 6 passages.
Without a concept from step A the words of the question are searched. The titles list has headings in the center's
language; in a translation with as many sections a picked heading stands for the section of the same place.

### 5.5 Cost of one answer

From list prices and assumed sizes (rules and instructions 1,200 tokens, conversation 600, passages 2,400, output
300, 200 titles, 250 out for step A; 2,200 in for step C; Sonnet with 300 thinking tokens). A conversation is three
answers. "Warm": all three within the cache lifetime. "Cold": none, as with e-mail or, on Claude, pauses over five
minutes. Economy costs the same on Claude and OpenAI.

| | First answer | Next, warm | 1,000 conversations, warm to cold | The same in Turkish |
|---|---|---|---|---|
| Economy, search | $0.0016 | $0.0009 | $4 to $5 | $5 to $6 |
| Economy, whole, 20,000 tokens | $0.0031 | $0.0007 | $5 to $9 | $6 to $12 |
| Economy, whole, 30,000 tokens | $0.0044 | $0.0008 | $6 to $13 | $8 to $17 |
| `gpt-6.1-terra`, search | $0.0070 | $0.0050 | $17 to $21 | $22 to $27 |
| `gpt-6.1-terra`, whole, 3,000 tokens | $0.0076 | $0.0026 | $13 to $23 | $17 to $30 |
| `claude-sonnet-5-6`, search | $0.016 | $0.013 | $41 to $48 | $51 to $60 |
| `claude-sonnet-5-6`, whole, 3,000 tokens | $0.018 | $0.008 | $34 to $54 | $41 to $67 |

Turkish is counted at 1.3 times the tokens of English; German is about 1.15 (measured with OpenAI's tokenizer,
assumed for Claude). Step C ($0.0003) is included, a summary ($0.0002) is not. The panel shows the
range, and after 50 answers the inbox's own measured average instead. The real figure is computed from the usage of
every response, never from these estimates.

Not built, with the reason: retrying a weak answer on Stronger (retrying 15% on Sonnet would add about twice the
whole Economy bill; the release test can justify it later); a cache of repeated answers (saves cents, risks stale
answers); longer cache lifetimes (dearer writes, no measured traffic yet); batch calls (up to a day of delay).

## 6. What the customer sees

### 6.1 It is an AI, first sentence, author, fixed texts, the label in the widget and the SDKs and the e-mail footer **[Exists]** (D4)

- The first AI text of a conversation, a greeting included, starts with a sentence the server adds, in the answer's
  language: "I'm the AI agent of {inbox}. You can ask for a person at any time." It cannot be edited or turned off.
  Reason: older widgets show no name on a bot's message **[Exists]**, so only the text reaches every client, the API
  and e-mail.
- Author type `bot` with `ai: true`; name chosen by the team (1 to 40 characters, default "AI agent"). New
  clients show the label "AI" beside the name and before the first message the line "An AI agent answers first."
- E-mail: a footer on every AI mail: "Written by an AI agent. Reply that you want a person and the team will
  answer."
- Fixed texts (first sentence, footer, notices, the greeting and thanks lines of 5.3) exist in the 47 widget
  languages, chosen by the answer's language (M53's resolver), else English.
- As built (Y-411): the sentence comes once in a conversation, also after a close, and again only when every text that
  could have carried it was redacted. The footer (Y-422, `aiFooters`) ends every mail the agent sends by itself, above the
  articles.
- As built (Y-413): the widget shows the label on messages and typing, in the reply preview as "{name} (AI)", which is
  also what screen readers hear. The line stands above the message box of a new conversation while `ClientInbox.ai.now`
  is true, and describes the box to screen readers.

### 6.2 Sources **[Exists]**

Up to 3 public articles named by the answer go as cards **[Exists]**, in the contact's language where published,
with the text fallback for older clients. Documents and team-only articles are never named to the customer.
The run keeps every source for the team.

### 6.3 Asking for a person: API and the buttons in the widget and the SDKs **[Exists]**

- "Talk to a person" stands under the composer while the AI is handling, in the widget and mobile SDKs. It sends
  an ordinary customer message ("I'd like to talk to a person.", in their language) with `ask_person: true`.
  Being a normal message, it counts as waiting, starts the SLA clock and notifies like any other.
- Written in words, step A or B recognises it. Either way it is granted at once: no question why, no attempt to
  persuade, no model call for the button.
- As built (Y-412): `askForPerson` (`ai_client.go`) hands over (`asked`) with the message, in a conversation the AI
  handles or would have taken with it, also without a consent or a budget. The summary for the team follows as after any
  handover (5.3 D), and only with a consent where one is asked for.
- As built (Y-413): the button is shown while `ai_handling` is true and leaves the text in the message box alone.

### 6.4 Drafts **[Exists]**

An AI draft has author `bot` with `ai` and is visible to everyone who sees the conversation **[Exists]**.
`GET /v1/drafts` takes `author=ai`. When a member sends it, the message's author becomes that
member and the message keeps `ai_draft: true` on `/v1` (never on `/client/v1`). Reason: a person read it and
answers for it; with the rule for key drafts the customer would see "AI" on a member's answer. Drafts of keys
keep their author. Keys and assistants cannot send an AI draft unless "Bots may send" is on **[Exists]**; then
the author becomes the key.

As built (Y-403): `author=bot` still lists the drafts of the agent too, for clients that do not know `ai`. A mail that a
member sends from an AI draft gets that member's signature. An AI draft cannot be scheduled, like any draft of somebody
else. "Draft with AI" answers `202` with the `run_id` that `ai-runs` will show; until that run has finished a second
request answers the same one. The new draft replaces an unedited one; while an edited one waits the answer is `409
ai_draft_edited`. The member's access is read again before each call and before the draft is stored. When the
customer wrote more while it ran, it starts over once.

**A member's own text from an AI draft [Exists]** (`ai_draft_source.go`, migration 00234). The AI draft belongs to
everyone, so a member who changes it does so in their own draft, which names it: `ai_draft_id` on `createMessage`
(also without `draft`) and `updateMessage`. It is set and cleared (`null`) by the client only, never guessed from the
text, kept on every save and shown to its member alone. It does not hold the AI draft: a new customer message still
replaces it, and "Draft with AI" still works, because nobody else can see the member's draft that would stop them.

- **Sending** is one transaction with the conversation locked: the message goes with exactly the member's text, files,
  signature choice and name, gets `ai_draft: true`, the run gets it as `reply_message_id`, `draft_edited_at` is set when
  the text differs in more than white space and formatting, and the AI draft is deleted and announced with an empty body.
- **Another reply was sent from the AI draft**, as it is or by another member: `409 ai_draft_sent`, also when a split has
  since put that reply in another conversation.
- **It was discarded**, also by a newer run, a redaction, a move, a merge or a split: `409 ai_draft_gone`. In both cases
  nothing is sent and the member's draft stays; without the field the text goes as their own reply.
- **The customer wrote again and the AI draft still waits**: it is sent. The panel says that it is older (11.6).
- **Scheduled**: only the member's own draft is scheduled, the AI draft goes on waiting. At its time the message goes as
  the member's own when the AI draft is gone, and stays a draft with `send_error` when another reply was sent from it.
- **While the agent handles the conversation** the reply ends that like any reply of a member (6.5). After a handover a
  text the check refused is such an AI draft too.
- A retry with the same `client_id` or `Idempotency-Key` answers the message sent first. API keys cannot set the field.
  Sending or editing the AI draft itself works as before, for clients that do not know it.

### 6.5 Handover and leaving **[Exists]**

**One way out.** Every end of `handling` goes through one function, `leaveHandling`: handover; a rule or member
assigns it; a member, key or assistant replies; "Take over"; move, merge, split, spam, trash, snooze or close; the
second thanks (5.3) **[New]**; the mode, the key or the feature turned off. It clears the state and the deadline and, when a customer's
message still waits and the conversation is not spam or trashed, sends the held notification and queues assignment
if nobody is assigned. The member who acted is not notified. State after it: `handed_over` for a handover, `stopped`
otherwise. With `YUVA_AI=off` the sweep keeps running and lets every conversation still in `handling` go.

**The held notification** is the ordinary `notify` job for the last waiting message with `handover: true`.
`classify` (`notifications.go`) then returns the new-conversation event of the inbox's mode when nobody is assigned.
Reason: otherwise it is "message in an unassigned conversation", which is off by default for agents, and only owners
and admins would hear of a conversation that no member was ever told about.

**Handover**, in one transaction: `leaveHandling` with a reason; a timeline event `ai_handed_over`; the customer's
notice; rules with that trigger (7.1), then assignment; then the summary as its own job.

| Reason | Meaning |
|---|---|
| `asked` | The customer asked for a person |
| `not_in_sources` | Nothing in the knowledge answers it |
| `needs_person` | Needs an account, a decision or an action |
| `instructions` | The team's instructions say so |
| `unsure` | Check failed, second question in a row, refused or broken answer, knowledge changed twice |
| `language` | Automatic answers are not released in this language (4.1) |
| `attachment`, `limit`, `provider`, `budget`, `turned_off` | As named |

- **Notice**, a `system` message, so the customer still counts as waiting: "I've passed this to the team. A
  person will answer here." and outside business hours "The team is away right now. A person will answer here
  when they are back." The team can write its own per language (up to 500 characters). Never the reason, never
  "the AI failed". The widget's away line with the opening time (M50 4.5) and its e-mail card for visitors
  without an address **[Exists]** show as usual. No notice by e-mail: the person's answer is the next mail, but for a
  greeting of the channel that waited (4.3).
- **Summary**, a note by the AI in the inbox's language, at most 80 words: what they want, what was already
  said, what is missing. One message needs none. A failed summary is left out.
- It is final until the conversation is closed. A member replying, being assigned or taking it ("Take over",
  which assigns it to them) stops the AI at once, also in the middle of an answer.

As built (Y-410): `ai_handover.go`, migrations 00222 and 00223.

- A customer waits when the last public message that is not from the system is theirs and the conversation is open or
  pending, as in `sort=waiting`. A snooze or a close by somebody therefore announces nothing. `leaveHandling` opens a
  pending conversation when a customer waits, unless the same change set its status.
- When it left because of a snooze, spam or the trash, `conversations.ai_held` keeps the notification until the
  conversation is back: the snooze ends, or it is opened, marked as not spam or restored. If the customer still waits, the team hears
  of it then and assignment is queued. A new message of the customer sends one notification for both; a close drops it.
- Closing clears the state, so the next question starts over; there is no `ai_stopped` then. `handed_over` and
  `stopped` stay until the close. Assigning a team is no exit; assigning a member is.
- Turning off the mode, the key or the feature is a handover with the reason `turned_off`, and a passed deadline one
  with `provider`. Changing a channel or removing the key queues the job `ai_let_go`; the sweep of every minute
  does the same for all workspaces. Notice and summary are written only when a customer waits.
- Notice: the team's text in the customer's language, else its own text when that language is the inbox's default or
  unknown, else the built-in one in 47 languages. The language is that of the last answer, else the contact's, else
  the inbox's.
- The summary counts the customer's messages the model may read. It costs up to 400 output tokens, is an `ai_runs` row
  with the purpose `summary`, one for each last message, and a failed one leaves a run without a note.
- The notification of a handover stands for everything that waits: when its message was redacted before it went out, push,
  Slack and e-mail tell of the newest message left, or show "…" when none is. The check of the e-mail is one job for each
  member and conversation, whatever queued it, and a mail goes out only if no other was recorded since it was prepared.
- The timeline event carries the reason as `ai_reason`; the client API shows neither the event nor the reason.

## 7. Effects on what exists

1. **[Exists]** Rules run first and unchanged. The AI's own messages and status changes trigger none (`noRules`), so
   nothing loops. **[Exists]** Trigger `ai_handed_over` and condition `ai_state`. The handover transaction queues the
   `AutomationRunArgs` of this trigger itself, keyed by the timeline event's id; `assignAfter` learns the trigger, so
   assignment follows those rules. When the same message also runs a rule with `assign_pool`, that assignment waits until the
   handover's rules ran or their job failed for good; a job that fails for good still queues the assignment it had to.
2. **[Exists]** (D7) After a text of the AI (answer, question, greeting or thanks line) the status becomes `pending` and
   the state stays `handling` without a deadline; a customer's reply reopens it **[Exists]**; `leaveHandling` makes it
   `open` when a customer waits. A run that sends no text never sets `pending`. The AI never closes: a rule with the
   idle trigger can **[Exists]**, and the rating is asked then as today.
3. **[Exists]** Customer messages notify nobody while the AI is handling; leaving it sends the notification of the
   last one (6.5). Reason: notifying on every message the AI answers would make automatic mode louder than none.
   Drafts mode is unchanged.
4. **[Exists]** Automatic assignment skips `handling`. Reason: it would give a member every conversation the AI
   answers. A conversation created through the API has no message yet: where the mode is `automatic` its assignment waits
   for the customer's first message (`awaitCustomerForAI`), so the setting decides and not which job runs first. A message
   the AI does not take queues assignment when nobody ever had the conversation.
5. **[Exists]** (D6) A bot's reply stops the SLA first-reply and next-reply clocks; system messages do not.
   Reports go on counting members' replies only; the AI has its own report.
6. **[Exists]** The mail for replies a visitor did not see (`continuity.go`) covers AI answers too, but no other bot's:
   without it a visitor who left would never get the answer. App push has no such limit **[Exists]**.
7. **[Exists]** `TypingAuthor.type` has `bot`, shown to the contact also in `async` inboxes (`client_realtime.go`),
   where a member's typing is not.
8. **[Exists]** `isOperator` (`audit.go`), `authorFor` (`conversations.go`) and `mayDeliver` (`mcp_tools.go`) learn
   an AI principal. Without it the AI would be recorded in the audit log as the server's operator and author
   messages as a member without an id.
9. **[Exists]** Moving to another inbox stops the AI and discards its draft (the sources are the other inbox's).
   Merging: `handling` ends through `leaveHandling` on every side; then `handed_over` on any side wins, else `stopped`;
   AI drafts of the sources are discarded, runs move to the target. Consent stays only when every merged conversation
   with a customer's message had it; otherwise it is cleared and the team answers: the widget asks only before the first
   message, since `/client/v1` does not say whether a conversation has a consent. As built
   (Y-404): moving and merging discard edited drafts too. Splitting discards every draft, since it
   answers both halves, redacts the summaries for the same reason (Y-410), and empties the stored copies of both, which a
   redaction in the other half would not find; it ends `handling` in both halves, each with its own notification and assignment; it moves the runs of the messages that move; the new conversation starts without consent.
10. **[Exists]** Slack posts and webhooks carry AI messages as any outgoing message.

## 8. Cost and budget

### 8.1 Meter, shown per run and in the report **[Exists]**

Every call writes its tokens and its cost in millionths of a dollar from the compiled prices, with the regional
factor of 2.2. Shown: on each run ("$0.0009"), on drafts, tries and saved questions, per month on the setup page,
and by inbox, purpose and day in the report. The panel says it is Yuva's calculation; the provider's invoice counts.

As built (Y-398): one row a day for each inbox, purpose and model in `ai_usage_daily`, written when the call ends. A call
with an unknown outcome is in it at its highest cost without tokens. One that a crash cut off is only in the month's
sum. Purposes are `answer`, `draft`, `summary`, `try`, `question`, `file` and `test`; a key test has no inbox.
Rows of a deleted inbox go with it, the month's sum stays.

### 8.2 Budget, handover of running conversations **[Exists]** (D9)

- `monthly_budget_usd`: 1 to 10,000, whole dollars, 10 at connection. Calendar month in UTC, like the other
  usage counters.
- **Reserve, then settle.** Before every call, each retry included, one statement adds the most this call can cost
  (estimated input at the dearest rate, the full output limit) to the month's sum, and fails when the result would
  pass the budget or, for customer runs, the daily share. Afterwards the difference to the real cost is taken off. A
  call whose outcome is unknown (timeout, lost connection, crash) stays counted in full, since the provider may bill
  it. So calls running side by side cannot pass the budget by our own count.
- **Warning** once a month at 80%: mail to owners and admins, attention card.
- **Hard stop** at 100%: no call of any kind starts, drafts, tries and file reading included. Conversations being
  handled are handed over (`budget`); new ones take the normal path.
- **Daily share**: runs a customer's message starts, answers and drafts alike, may use a fifth of the budget in one
  UTC day; then they rest until midnight, with one mail. "Draft with AI", tries, saved questions and files, which a
  member starts, are outside it. Reason: anyone can write in a public chat, and one night of abuse must not spend the
  month or take the members' own drafts away.
- Raising the budget continues at once. The per-conversation, per-contact and per-network limits of 4.2 come
  first.

As built (Y-398):

- `completeAI` (`api/internal/api/ai_budget.go`) is the only way to a paid call: it reserves, makes one call and
  settles. A retry is another `completeAI`. Refusals are `errAIPaused` (month) and `errAIDayStopped` (day); both
  are the reason `budget`. The caller still has to mark the connection failing on `key`, `credit` and `model`.
- The highest cost comes from `ai.MaxCost`: the estimate of 3.5 plus 500 tokens and the schema, all at the price of a
  cache write, the whole output limit, 6,000 tokens for a PDF page. It is an estimate: should a prompt have more tokens
  than estimated, its real cost is counted and the sum can end above the budget by that difference.
- An answer without usage counts as unknown. Errors that are not billed (`busy`, `key`, ...) give everything back. If the
  settlement itself fails, the call stays counted in full.
- The month is a call's month at its start, also when it ends in the next one.
- 80% is measured with the calls that are running. The warning is one mail a calendar month, also when the budget is
  raised after it. `spending.state` is worked out on each read: `ok`, `warning` from 80%, `spent` from 80% once a
  call was refused. For that `ai_budgets` has a column more than planned, `stopped_at`: a call is refused before the
  sum reaches the budget, so the sum alone cannot tell that the agent stands still.
- **[Exists]** Whether a customer's message goes to the agent and `now` of the widget ask the same: `stopped_micros` and
  `day_stopped_micros` (migration 00237) keep, for each model, the most the smallest refused call of a customer's run
  could have cost, and inboxes with that model rest while the sum leaves less than that. A model that was not refused
  tries, and so does what a member asks for: the reservation guards the budget. An answer already written goes out. The
  setup page shows the stop of any model. The agent goes on by itself on a new day, in a new month, after a raise, and when calls that ran beside
  the refused one cost less than they held.
- The daily mail goes out at the first refused run of a day; raising the budget opens the share again, and a second
  mail follows if that is spent too. Runs that had started and still fit the share go on.

## 9. Security and privacy

### 9.1 Security

- **[New]** Injection: the worst a customer's text can do in automatic mode is a wrong sentence to that same
  customer. The model has no tools, no contact data, no other conversation, no key and no team-only text that
  was not marked for answers; a draft may hold team-only text, so a member reads it first. Its output is a fixed
  schema; links are limited to known ones; step C rejects what the passages do not say. The team's
  instructions are repeated to customers if the model is tricked: the field says "Do not write secrets here."
- **[Exists]** One gate stands before every model call that uses a conversation's text: answers, drafts, "Draft with
  AI", Try it, questions saved from a conversation and the summary. The caller may see it (`visibleConversation`,
  `access.go` **[Exists]**), it belongs to the inbox whose knowledge is used, the inbox is a support inbox and not a
  personal mailbox, it is not trashed or spam, and consent is given where `ask_consent` is on. A mismatch is
  `404 not_found`, missing consent `409 ai_consent_missing`. As built (Y-400): `aiConversation`, asked again before
  every call of a run, so a conversation trashed meanwhile is not sent on. Try it, drafts and "Draft with AI" call it.
  As built (Y-403): `conversations.ai_consent_at` is the consent, set by `ai_consent` (10.3).
- **[Exists]** Every query for passages filters by `workspace_id`, `inbox_id` and audience, in one function used by
  answers, drafts, tries and MCP. OpenAI cache keys are a hash of workspace and inbox; Claude caches belong to
  the key's workspace.
- **[Exists]** Documents are treated as data too, also while reading a PDF. HTML is never rendered from model
  output.
- **[New]** Job arguments, logs, traces and metrics hold ids, model, counts and error kinds, never text.
  Provider error texts are reduced to the kinds of 2.4, since some repeat the request.
- **[New]** Audit: `ai.connected`, `ai.key_replaced` (provider, region, hint), `ai.disconnected`,
  `ai.budget_changed` (from, to) (these four **[Exists]**), `ai.settings_changed` (field names), `ai.mode_changed` (from, to; the target is the channel) **[Exists]**,
  `ai.document_added`, `ai.document_deleted`, `ai.document_audience_changed`, `help.article_ai_use_changed` (from, to)
  **[Exists]**. Targets workspace, inbox, channel, article.
  No entry per answer; the run is the record.

### 9.2 Privacy

- **[Change]** "Nothing is sent to third parties except what a channel is configured to send"
  (`architecture.md`, Privacy) gains: the workspace's chosen model provider, for inboxes with the AI on, under
  the workspace's own account. **[Exists]** in `architecture.md`.
- **What is sent**: 5.2, the passages, and files being read. The setup page lists this before the key is
  entered, with links to the provider's data terms. Facts stated in the guide with their date: neither provider
  trains on API data by default; OpenAI keeps abuse logs up to 30 days; Claude's pages say "not retained by
  default" in one place and "deleted within 30 days" in another, so both are linked and none is promised.
- **For the customer**: the line before the first message links the team's `privacy_url`. The guide has a
  paragraph for the team's privacy page: "Our support chat is answered first by an AI agent. Your messages are
  sent to {provider} to write the answer. Do not send passwords or card numbers. You can ask for a person at any
  time." It says that it is not legal advice.
- **Consent (D5)**, widget **[Exists]**: with `ask_consent` on, the widget asks once per conversation, before its first
  message: "Ask the AI agent" or "Talk to a person". The choice can be changed until that message is sent, which carries
  `ai_consent` or `ask_person`; a message sent without a choice carries neither and goes to the team. Until the client
  sends `ai_consent: true` no text goes to the provider, drafts included. Clients that cannot ask, and e-mail, stay
  without AI. The time is stored on the conversation.
- **Kept in Yuva**: messages and drafts as any message; runs without text (ids, reason, model, tokens, cost);
  daily cost totals without people; tries are not stored; saved questions are, with their last answer, since a
  member saved them.
- **Deletion**: runs, consent and saved questions made from a conversation **[Exists]** go with it, by foreign
  key, and so with contact deletion, retention and trash. Deleting a document deletes its file, text and passages at once.
  Files need code in two places, since foreign keys remove only rows: the keys of `ai_documents` are collected in
  inbox deletion (`deleteInboxTx`, `inboxes.go`) and in `PurgeWorkspace` (`deletion.go`) and queued for
  `storage_delete` in the same transaction **[Exists]**; the deletion of one document and the replacement of its file queue theirs too **[Exists]**. What the provider kept follows its own terms.
- **Redaction** **[Exists]** of a public message, the customer's or the team's, (`redact.go`) treats every AI draft and AI summary written after it in that
  conversation as redacted too, in the same transaction: their copies in events, webhook deliveries and stored
  idempotent replies are rewritten (`rewriteCopies`, `redact_copies.go`), Slack posts are scrubbed
  (`scrubSlackMessage`), and their deletion is announced with an empty body, not with the text as `draft.deleted`
  carries it when a member deletes one. As built (Y-404): drafts that were overtaken, discarded or deleted before
  count too, found by the `draft.*` events they left, and so do drafts somebody edited. A draft that was sent is an
  answer; redacting one that a member wrote from an AI draft also empties the copies of that draft (`ai_draft_id`). Drafts
  that members wrote from an AI draft and deleted are treated like deleted AI drafts; those that wait stay. Saved questions made from the message go with it **[Exists]**. A run that read the message before drops its
  text (5.1 step 5). An answer already sent is a message like any other and is redacted by hand.
- **Export**: the export of one person's data (M52) marks messages written by the AI. Runs are not in it: no
  content.

## 10. Contract

### 10.1 Tables (migrations named by purpose; take the next free number)

All have `workspace_id` with cascade, and composite foreign keys as elsewhere.

| Table | Columns |
|---|---|
| `ai_connections` (key `workspace_id`) **[Exists]** | provider, region, price_factor (percent, empty until a call told it), sealed_key, key_hint, provider_workspace_id, has_stronger, state (`ok`, `failing`), failing_since, failing_notified_at, last_error (`key`, `credit`, `model`), last_error_at, checked_at, monthly_budget_usd, connected_by_member_id and connected_at (of the present key), times |
| `ai_budgets` (key `workspace_id`, month) **[Exists]** | spent_micros (reservations included), day, day_customer_micros, warned_at, stopped_at, day_stopped_at |
| `ai_inboxes` (key inbox) **[Exists]** | name, instructions, model, handover_text, handover_translations, privacy_url, ask_consent, other_languages, use_help_center, title_ids, titles_picked_at, times |
| `ai_channels` (key channel) **[Exists]** | mode, closed_mode, updated_at; the inbox is the channel's |
| `ai_documents` **[Exists]** | inbox_id, title, locale, kind, audience, body, state (`reading`, `waiting`, `to_review`, `ready`, `failed`), created_by_member_id, times. For files: storage_key, filename, size_bytes, pages, reviewed_by_member_id, reviewed_at, error, cost_micros, read_id (the reading under way, so a job of a replaced file stops) |
| `ai_document_parts` (key document, first_page) **[Exists]** | inbox_id, pages, attempts, body; only while a PDF is read or failed |
| `ai_passages` **[Exists]** | inbox_id, article_id or document_id, locale, position, audience, title, heading, keywords, body, hash, tokens, search_config, search (GIN) |
| `ai_contexts` (key inbox, audience, kind) **[Exists]** | kind (`titles`, `whole`), body, hash, tokens, provider, ref_ids, built_at |
| `ai_runs` **[Exists]** | conversation_id, message_id, inbox_id, purpose (`answer`, `draft`, `summary`), requested (kept when the member is gone), requested_by_member_id, mode, outcome, reason, language, reply_message_id, passage_ids and given_ids (what the model was given), article_ids and document_ids (what the text names), team_content, model, prompt_version, input, cache_read, cache_write and output tokens, cost_micros, ms, draft_edited_at, draft_discarded_at, source_withdrawn_at, verdict, verdict_by_member_id, created_at; unique (workspace_id, message_id, purpose) where no member requested it |
| `ai_usage_daily` **[Exists]** | day, inbox_id (empty for key tests), purpose, model, calls, input, cache_read, cache_write and output tokens, cost_micros |
| `ai_questions` **[Exists]** | inbox_id, question, locale, expect (`answer`, `hand_over`), expected article and document ids, message_id (cascade), read_message_ids, created_by_member_id, times; run_id, run_at and run_error of a run under way or stopped; last run: outcome, reason, answer, language, sources, model, cost, ran_at, verdict, verdict_by; the run before it: outcome, reason, answer, verdict, ran_at |

Columns: `conversations.ai_state`, `ai_reason`, `ai_since`, `ai_deadline`, `ai_held`, `ai_message_id`, `ai_consent_at` **[Exists]**;
`messages.author_ai`, `messages.ai_draft`, `messages.ai_draft_id`, `help_articles.ai_use` **[Exists]**. The check on `automation_rules.trigger` (00113, last
widened in 00137) has `ai_handed_over` since 00235 **[Exists]**; its down step deletes the rules that use it, as 00137 does. Runs older than
13 months are deleted **[Exists]**, but for those of a draft that still waits; the daily totals stay.

### 10.2 Operations

"Panel" means an owner or admin signed in to the panel. "Manage" also allows keys and tokens with `inboxes:manage`.
Reads need `inboxes:read` and access to the inbox; reads of documents and passages need `help:read` as well, because
passages hold team-only articles, which no key reads without it. So do the writes that answer with a stored document
(`PATCH`, `POST .../file` and `POST .../retry`, their `409 version_conflict` too). Agents read, and write nothing but verdicts and
drafts. Cost fields are absent for agents. Another workspace's or an unseen inbox's id is `404 not_found`.

| Operation | Who | Result |
|---|---|---|
| `GET /v1/ai` **[Exists]** | read | `Ai`: connection without the key, model choices with the languages each passed and failed the release test in, state; key hint, prices, budget and `spending` (month, state, spent, the customers' daily limit, what they spent today, rest until) for owners and admins in the panel only |
| `PUT /v1/ai/connection` **[Exists]** `{provider, key, region?, provider_workspace_id?}` | panel | tests, then stores |
| `POST /v1/ai/connection/test`, `DELETE /v1/ai/connection` **[Exists]** | panel | `200 Ai`, `204` |
| `PATCH /v1/ai` **[Exists]** `{monthly_budget_usd}` | panel | `200 Ai` |
| `GET`, `PATCH /v1/inboxes/{inboxId}/ai` **[Exists]** | read, manage | `AiInbox` with knowledge counts, channels and, for owners and admins in the panel, `measured`: for each model with 50 texts sent as an `answer` or more, their number and average cost (handovers, questions back and greetings do not count); `name`, `model` and `use_help_center` by manage; all that customers get to see or that steers answers (`instructions`, `handover_text`, `handover_translations`, `privacy_url`, `ask_consent`, `other_languages`) panel only |
| `PUT /v1/channels/{channelId}/ai` **[Exists]** `{mode, closed_mode?, seen?: {mode, closed_mode?}, other_languages?}`; `seen` are the modes the caller read, `other_languages` the inbox's setting, stored with the modes or not at all | panel | `200` |
| `GET`, `POST /v1/inboxes/{inboxId}/ai/documents` (JSON text or multipart file) **[Exists]** | read, manage; for `customers` see 3.2 | page; `201 AiDocument` |
| `GET`, `PATCH`, `DELETE /v1/ai/documents/{id}`; `GET`, `POST .../file` (download, replace); `POST .../retry` **[Exists]** | read, manage; for `customers` see 3.2 | |
| `POST /v1/ai/documents/{id}/confirm` **[Exists]** `{base_version}` | panel | `to_review` becomes `ready` |
| `GET /v1/inboxes/{inboxId}/ai/search?q=&locale=&limit=` **[Exists]** | read | the passages the words find, each with its `audience`; no model |
| `POST /v1/inboxes/{inboxId}/ai/try` **[Exists]** `{question or conversation_id, model?}` | panel | text, outcome, sources, steps, cost; nothing stored or sent; the conversation passes the gate of 9.1 |
| `POST /v1/conversations/{id}/ai-draft` **[Exists]** | members who may reply | `202 {run_id}`; the draft arrives as `draft.created` |
| `GET /v1/conversations/{id}/ai-runs` **[Exists]** | `conversations:read` | runs, newest first; titles of the sources with `help:read` only |
| `PUT /v1/ai/runs/{id}/verdict` **[Exists]** `{verdict: right or wrong}` | members | `200` |
| `/v1/inboxes/{inboxId}/ai/questions`, `/v1/ai/questions/{id}` **[Exists]** | panel; reads read | list, add, change with verdict, delete |
| `GET`, `POST /v1/inboxes/{inboxId}/ai/questions/run` **[Exists]** `{confirm_cost_usd}` | panel | expected cost, how many wait; `202`, answers all again |
| `GET /v1/ai/report?from&to&timezone&inbox_id` **[Exists]** | `inboxes:read`; the cost only for owners and admins in the panel | 11.5 |

**[Exists]** `GET /v1/conversations`: filters `ai_state` and `ai_reason`, lists, also in saved views, read through
`conversations_ai_state_idx` (migration 00224); `ai_reason` finds conversations that are `handed_over` now.
**[Exists]** `HelpArticle.ai_use`, `Conversation.ai` `{state, reason?, since}`, `MessageAuthor.ai`, `Message.ai_draft`, `ai_draft_id` on a member's own draft, `EventType`
`ai_handed_over` and `ai_stopped` with `MessageEvent.ai_reason`.

| Status, code | Message |
|---|---|
| 400 `validation_failed` | `provider must be anthropic or openai`; `region is only for openai`; `monthly_budget_usd must be 1 to 10000`; `name must be 1 to 40 characters`; `instructions must be at most 4000 characters`; `audience must be customers or team` |
| 400 `ai_key_refused` | `the provider refused this key`; `this is an admin key; create a normal API key`; `this key needs the Claude workspace id`; `this key has no access to {model}` |
| 400 `ai_no_credit` | `the key works but the account has no credit or reached its spend limit` |
| 409 `ai_not_connected` | `connect Claude or OpenAI first` |
| 409 `ai_no_knowledge` **[Exists]** | `publish an article or add a document before the AI can answer` |
| 409 `ai_mode_changed` **[Exists]** | `somebody changed what the AI does in this channel; look at it again` |
| 409 `ai_consent_missing` **[Exists]** | `the customer has not agreed to the AI agent yet` |
| 409 `ai_draft_edited` **[Exists]** | `a draft of the AI agent that somebody edited waits to be sent` |
| 409 `confirm_cost_mismatch` **[Exists]** | `the run is expected to cost more than confirm_cost_usd`; `reading the PDF may cost more than confirm_cost_usd` |
| 409 `document_not_read` **[Exists]** | `the document has no text yet` |
| 409 `document_not_failed` **[Exists]** | `only a document that could not be read is read again` |
| 409 `document_not_to_review` **[Exists]** | `the document has no text that waits to be confirmed` |
| 413 `file_too_large` **[Exists]** | `a file can have at most 10 MiB` |
| 409 `ai_draft_sent` **[Exists]** | `a reply from this draft of the AI agent was already sent` |
| 409 `ai_draft_gone` **[Exists]** | `this draft of the AI agent no longer waits in the conversation; without ai_draft_id the text goes as your own reply` |
| 409 `ai_question_answered_again` **[Exists]** | `a newer run answered the question; look at its text first` |
| 409 `ai_question_source_gone` **[Exists]** | `the message was redacted or is no longer in the conversation` |
| 409 `limit_reached` **[Exists]** | `an inbox has at most 200 saved questions` |
| 409 `ai_paused` | `the monthly budget is spent`; `the provider refuses the key` |
| 409 `purpose_mismatch` **[Exists]** | `the AI agent works in support inboxes only` |
| 422 `document_unreadable` **[Exists]** | `the file is encrypted`; `the file has no text`; `a PDF can have at most 100 pages`; `a file can have at most 400000 characters of text`; `the file is damaged or cannot be read`; `the file must be a PDF, a Word document (.docx), Markdown, text or HTML` |
| 422 `hosted_limit` | `an inbox can have at most {n} documents` |
| 502 `ai_provider_error` | `the provider did not answer; try again` |

Rows without a tag are **[New]**. As built (Y-399): `GET /v1/inboxes/{inboxId}/ai` always answers, with the defaults and
`set_up: false` before the first `PATCH` or document; a mail inbox gets `409 purpose_mismatch` on every operation of
the agent. An inbox with documents cannot become a mail inbox. Changes are audited as `ai.settings_changed` (field
names only), `ai.document_added`, `ai.document_deleted` and `ai.document_audience_changed`. `hosted_limit` names
`YUVA_AI_MAX_DOCUMENTS`.

As built (Y-400): Try it works as an automatic answer would, with what customers may be told and with step C; the text
C refused, or could not check before the budget ran out, comes as `refused_text`. Its answer names the `reason`, `knowledge` (`whole` or `search`) and
`prompt_version` too. One try runs at a time in a workspace, a second gets `429`. An `Idempotency-Key` is ignored,
since keeping the answer for it would store it. The budget spent before the first call is `409 ai_paused`, later in the run
the reason `budget`; a provider that fails is the reason `provider`, not `502`.

As built (Y-408), `ai_questions.go`:

- `POST .../questions` takes `question`, `conversation_id` (the customer's last message) or `run_id` (a run with the
  verdict `wrong`; the message it answered). With one of the two, `question` is the text as the member edited it.
  `message_id` beside `conversation_id` names the message the member saw instead of the last one; a source that was
  redacted since, or is no longer in the conversation, is `409 ai_question_source_gone`, so its text is never stored
  against another message. Texts
  from a conversation are masked before they are stored; the conversation passes the gate of 9.1, when the question is
  saved and before each call of a run.
- A question goes with its message. One whose text a member wrote also goes when an earlier message of that conversation is
  redacted, as it may repeat it (`read_message_ids`, which an edit after a split only adds to). Moving a conversation to another
  inbox or deleting it for good deletes every question that may repeat one of its messages; merging and splitting keep them.
  No answer is kept for an `Idempotency-Key`, since that copy would outlive a redaction.
- The estimate comes from `AIEstimate`, the same as for the release test. A run starts only with the estimate the member
  saw; when it is higher by then, nothing starts. A second run does not start while one is under way.
- The job `ai_questions` answers one question in the shared slot, then lets others work before the next. When the budget is
  spent or the provider fails, it ends; the questions left keep their last run and get `run_error`. A conversation that may not
  be used skips its question only.
- Answers are made as for Try it, but always as in opening hours, so that two runs can be compared. A changed question
  drops its results. "As expected" means that it handed over exactly when it should; the expected source is met when the
  text names one of them. Both are worked out when read. A verdict names the run it is about by `ran_at`.
- An inbox with saved questions cannot become a mail inbox.

`YUVA_AI=off` removes the feature: its routes answer `404`, no model is called and the panel hides it; the sweep
still lets conversations in `handling` go (6.5). Default `on`; it does nothing without a key. **[Exists]** for the
routes above; a key or token gets the `404` too, before its rights are checked.

### 10.3 Client API **[Exists]**

- `ClientInbox.ai` `{name, now, ask_consent, privacy_url?}`: present when the session's channel is `automatic`
  at some hours and the AI can work; `now` says if it answers at this moment. `inbox.updated` **[Exists]**
  brings changes.
- `ClientConversation.ai_handling` (boolean); `ClientMessageAuthor.ai`.
- `ClientMessageCreate` and `ClientConversationCreate`, also multipart: `ask_person`, `ai_consent`. Ignored
  without an error when the AI is not on, so clients need no second path. Reasons, sources of documents and cost
  are never on `/client/v1`.

As built (Y-412), `ai_client.go`:

- `ai` is absent while the connection is failing; `now` is `false` outside the hours of `automatic` and while the budget
  or the day's share is spent. A change of settings goes out at once; hours, the budget and a refused key change without
  an event, so an open connection looks again with its heartbeat, every 30 seconds.
- `ai_handling` is always sent, also in `conversation.updated`, which goes out when it changes. A typing AI has
  `ai: true` as its messages do.
- `ai_consent: true` is kept with the time of the first one, before the message is claimed, wherever the channel's mode
  is not `off`, so drafts can be written too. `false` is as if it were not sent and takes nothing back.
- In multipart a value other than `true` or `false`, as written here, is `400`.

### 10.4 Events, webhooks, MCP

- **[Exists]** Webhook and feed type `conversation.ai_handed_over` `{conversation, reason, message_id}`, sent only to
  endpoints that list it; `message_id` is the customer's message that waits, absent when none does.
  `sdk/go/webhook` has it. AI answers are `message.created` and drafts `draft.created` **[Exists]** with
  `author.ai`. Realtime only: `ai.updated` for settings, documents, budget.
- **[Exists]** MCP (`mcp_ai.go`): `get_ai_agent`, `search_ai_knowledge` (needs `help:read` too), `get_ai_report` (read),
  `save_ai_text` (a typed document, always `team` with no `audience` input; a member opens it to customers in the
  panel). Reason: a customer's message that tricks an assistant must not plant an answer for every customer. No tool
  for the key, budget, modes, tries or saved questions. `search_conversations` takes the new filters. Architecture's
  rule that customer text comes only as `customer_content` holds **[Exists]**. As built (Y-420): `save_ai_text` needs `help:read` beside `inboxes:manage` and also changes a typed text for
  the team; one open to customers is refused to every caller, a key with `help:publish` included, with the document locked.

## 11. Panel

Strings in all 47 panel languages; everything at 390 px, by keyboard, light and dark, on the settings kit
(`settings-forms.md`). Agents see the pages read only, without key hint and money.

### 11.1 Setup, Settings › AI agent › Connection **[Exists]**

- Not connected: one sentence, what is sent and to whom, provider choice, key field with a link to where keys
  are made, region for OpenAI, Connect. States: testing, refused (message under the field), connected.
- Connected: provider, hint, who and when, state; Test, Replace key, Remove (typed confirmation naming the
  channels that stop). Budget card: amount, spent this month as a bar with the daily rest note, link to the
  report.
- Attention card first when the key fails or the budget warns, with the way to fix it.

As built (Y-401): the page is `/settings/ai`. The dialog of Remove names each channel that is not `off`, with its inbox
(Y-405). No realtime event tells of a change, so the open page asks again every 30 seconds.

### 11.2 The agent of an inbox, Settings › AI agent › {inbox}, Automatic and measured average **[Exists]**

Cards: Name and model choice (Economy, Stronger, each with "about {a} to {b} for 1,000 conversations" from 5.5 for
this inbox's knowledge size and language, and after 50 answers its own measured average); Instructions
(examples of tone and of topics to hand over); Channels (a row each with "In business hours" and "When closed");
Handover text per language with a preview; Privacy (link, ask first). Choosing Automatic opens a dialog: what
customers will see, the languages it answers in for this model and the "Answer in other languages too" tick, the
result of the saved questions or "You have not tested this agent", and Turn on.

As built (Y-414): Turn on saves that choice of that channel at once, in one call with the tick; other unsaved choices of the
card stay unsaved. Both the dialog and the card send `seen`; on `409 ai_mode_changed` the modes are read again. For an e-mail channel (Y-422) the dialog also says which mail is answered: a proven sender, to this address alone, one an hour for each person, each marked as written by an AI, all else a draft; or, where customers must agree first, that mail stays with the team. While a channel is automatic, the card
names the languages and opens the same dialog to change them. The measured average is shown as the range is, for 1,000
conversations of three answers, with the number of answers it rests on; a model without one keeps its range.

As built (Y-402): the page is `/settings/ai/{inboxId}` with the tabs Settings, Knowledge and Try it; `/settings/ai`
lists the inboxes. An inbox without an agent shows one button that sets it up with the defaults. The range is shown
to owners and admins once a key is connected and there is something to tell customers, because prices go only to
them.

As built (Y-405): the Channels card offers Off and Drafts for each channel and saves them together; without a key it
cannot be changed. It says that the text goes to the connected provider and that each draft costs money there. An inbox without business hours and closed days is told that it counts as always open. Agents read
the modes.

### 11.3 Knowledge **[Exists]**, last read, filters and where a text was used **[New]**

A list of articles and documents in one table: title, language, who may be told, state, last read, cost for
files; filters; add text, add file (with the audience question and the PDF estimate). A line on top: "Everything
fits in one request" or "The agent searches {n} passages". Document page: the text, editable, the original,
where it was used. The article editor gets "AI agent: use, do not use, tell customers (team-only)". A file
to check opens the text beside the original with numbers, dates and addresses highlighted, and "The text is right".
States: loading, empty (links to Help center and Add text), reading, to check, failed with reason and Retry.

As built (Y-402): the table shows title, language, who may be told and state. The API tells how many articles
are still to be read (`knowledge.articles_waiting`, without those that have no text), not which, so an article shows
Published and a line counts them. The page asks again every few seconds while something is being read, and stops when
nothing moved for five minutes. A save sends only what was changed, and a text someone else saved meanwhile is not
overwritten before the member chose. The switch "Use the help center" stands above the table. A text has its own
page to read, change and delete it.

As built (Y-418): "Add file" is a dialog. The first request carries no confirmed cost, so the server answers with the pages
and the estimate and stores nothing; the dialog then asks "Read this PDF?" with "up to" that cost, and only that step
starts the reading. A failed file shows its reason and "Try again" in the table and on its page; its page also has the
size, pages, cost with the confirmed ceiling, who checked it, Download and "Replace file". The check page has the text and the original side by side,
one at a time below 1024 px. The panel's content policy allows neither a PDF in a frame nor WebAssembly, and files are only
served as attachments, so the panel draws the original itself with pdf.js and its decoders in JavaScript, loaded only
when the original is shown. "Try again" on a reading that stopped at the confirmed cost asks for the server's figure for
the pages left; a text that is too long offers only "Replace file". "The text is right" saves a changed text first, then confirms that version. Marks are found by rules in the
panel, per line, and are a help for the eye, not a check. The article editor asks before "Tell customers", and shows the
choice only where the inbox has an agent. The table lists team-only articles too, and says "Not used" for an article
kept from the agent.

### 11.4 Try it and saved questions

- **Try it** and "Save question" **[Exists]**: a question or a real conversation,
  model choice; shows the answer as the customer would get it, or the handover and its reason, the passages used, each
  step with tokens and cost. "Save question".
- **Saved questions** **[Exists]**: what is expected (an answer, with sources if wanted, or a
  handover), added by hand, from a conversation (personal data masked, editable before saving) or from an answer marked
  wrong. At most 200 per inbox.
  "Run again" shows its estimated cost first, then for each question what came out now and the time before. Handed
  over as expected and expected source used are decided by rules, without a model; whether a text is right is the
  member's click. Reason: a verdict by the Stronger model costs about $0.011, seven times the Economy answer it
  judges.

As built (Y-409): "Saved questions" is a fourth tab of the agent's page. Agents read it; owners and admins add, edit,
judge, delete and run. A row shows what is expected, what came out now and the time before, the sources and the
verdict; opened, it shows both texts and whether an expected source was used. "Save question" stands under the result
of a try and, for owners and admins, in "Why this answer" once an answer is marked wrong (shortcut `4`). The dialog
shows the customer's text and stays with the message it opened with, whose id it sends; only an edited text is sent, so
an untouched one is taken from the message by the API. When that message is removed or moved meanwhile, the dialog drops
the text and says so. Nothing in it can be changed while it saves. A removed message, or a conversation that is moved or
deleted, takes its questions out of the open list at once, and the list is read again. The
sources offered are published articles and texts for customers. A source that is no longer available is left out when
the sources are changed. "Run again" asks with the estimate and sends that amount; when the estimate went up, the
dialog shows the new one and asks again. No realtime event tells of a run, so the open list asks every 3 seconds while
a question waits, and stops when nothing moved for five minutes.

### 11.5 Report, Reports › AI agent **[Exists]**

Conversations the AI answered; handed over, by reason; **closed without a person** (no member reply and not
reopened in 72 hours, named exactly so and never "resolved"); drafts sent unchanged, edited, discarded; ratings
beside the team's; answers marked wrong; cost by day, inbox and purpose. "Questions without an answer" opens the
list filtered by `ai_reason=not_in_sources`, each with "Write the missing answer" (article or text). CSV as
other reports.

As built (Y-419): `ai_report.go`, migrations 00235 and 00236.

- Only support inboxes the caller sees count; conversations in the trash do not. Everything but the cost counts in the inbox
  the conversation is in now, as in the team's reports, so a caller learns nothing about one moved to an inbox they do not see. Days are those of `timezone`, but the
  cost has the UTC days it is stored in.
- Answered, drafts and answers marked wrong come from `ai_runs`. Handovers come from the timeline events: a customer who
  asks for a person, a limit, a passed deadline and a mode turned off hand over without a run.
- Closed without a person looks at the conversation's last answer of the period and the first close after it, once 72
  hours have passed. A member's reply since the close before that answer, or one in the 72 hours
  after, rules it out, as a reopening does.
- A draft is discarded when somebody deletes it (`ai_runs.draft_discarded_at`, kept since 00235). One that a newer draft,
  a move or a withdrawn source removed is not counted.
- A rating belongs to the team when a member replied in the turn that was rated, else to the AI when it did.

As built (Y-421): the page is `/reports/ai`, with the period and the product of the other reports; their other filters do
not apply, since the API has none. The CSV is written in the browser from the answer on the screen, one figure a row, so
it has the cost only for those who see it.

- "Questions without an answer" is a list on the page and a link to the same list in the inbox. It holds the
  conversations that are with the team for this reason now, whatever the period: `ai_reason` finds no closed one.
- "Write the missing answer" opens a new article in the help center of the inbox, or a new text of its agent for owners
  and admins, with the subject as the title. Without a help center only the text is offered. A chat has no subject: the
  row and the title show the customer's last message before the handover, cut to 120 characters.
- Cost shows only when the API sends it. Its days are UTC days, and tests of the key stand beside the inboxes.
- The inbox filters by `ai_state` and `ai_reason` while a provider is connected. The rule editor offers the trigger for
  every inbox but a `mail` one, and the condition for every trigger but `mail_received`.

### 11.6 Conversation, "Why this answer", drafts, handling and inbox **[Exists]**

- AI messages carry the name, "AI" and a "Why this answer" toggle: sources, model, cost, prompt version, and
  Wrong answer **[Exists]**.
- While handling: a bar "The AI agent is answering" with Take over. After handover: a bar with the reason and
  the summary note.
- Reply box: "Draft with AI"; a pending AI draft with its sources, the team-only mark, Use, Discard. No draft:
  the reason in one line **[Exists]**.
- Inbox: view "AI agent" (handling), and a small mark on rows; a handed-over row shows the reason.

As built (Y-414): Take over is the shortcut `M` and assigns the conversation to the member. The bar after a handover goes
once a person or a key has replied, and the reason leaves the row when the conversation is no longer open. The view is
listed while a provider is connected and has no count. It can be saved as a view like any other list (Y-421).

As built (Y-405): "Why this answer" is on the pending draft and on a message that began as one ("From an AI draft"), as
long as its run is kept. "Wrong answer" is a toggle; taking it back stores `right`. "Draft with AI" is offered once the
inbox has an agent, a key is connected and the customer wrote something. Shortcuts: `1` Draft with AI, `2` Why this
answer, `3` Wrong answer. A run that ends without a draft sends no event, so the open conversation asks for its runs
every 2 seconds after a request and every 5 seconds after a customer's message in a channel with drafts, for 3 minutes at
most. The line above the reply box also tells that the budget is spent or the key fails; before a request, a spent budget
is known only to owners and admins. "Use this reply" puts the draft under what the member already wrote; only the
untouched text of an earlier draft is replaced. In e-mail the reply box then saves its text as the member's own draft, as
it saves anything typed: the agent's draft stays as it was, and only this member sees the edits. The saved draft names the
agent's draft (`ai_draft_id`, 6.4), and so does a reply sent without one, as in chat and apps; the panel never finds that
out from the text. Emptying the reply box forgets it. A saved draft gets the text on the screen once more right before
it is sent, since another device may have changed it; the send itself is one request. When it answers `ai_draft_sent` or
`ai_draft_gone`, or saving does, the text stays in the reply box without the link, the line above it says so, with the
name of the member whose reply went out when the run of that draft shows it, and sending again sends it as the member's
own. The marks stay while the text is in the reply box, and a warning appears when its draft was discarded or sent
meanwhile; until the member decides, the saved draft is kept without that text. A draft from before the customer's last
message says so, and the reason the newer run made none stands beside it. Replies by rules do not count as answers.
Sources are linked where they are now; one the member may not see has neither title nor link.

## 12. Tests

### 12.1 Code

| File | Covers |
|---|---|
| `api/internal/ai/*_test.go` | Both clients against recorded answers: usage, regional factor, each error kind, refusal, cut and schema failure, our own retries. With every environment variable both SDKs read set, a profile file and a proxy: the exact headers and host sent. Redirects and private addresses refused |
| `ai_connection_test.go` | Sealed, never returned, replace keeps the old key on failure, master-key rotation, every role, key, OAuth and other workspace |
| `ai_index_test.go` | Cutting, five languages, keywords, unpublish and audience change in the same transaction, DOCX and HTML, limits, broken and encrypted files, PDF halving, `to_review`, who may write `customers` text (member, key with and without `help:publish`, OAuth, MCP), a key without `help:read` and a team-only article, files removed with inbox and workspace |
| `ai_search_test.go` | Word pairs that must meet: fatura/faturamı, iade/iadesi, hata/hatası, bildirim/bildirimleri, kayıt/kaydı, ödeme/ödemem, silme/silerim, çalışma/çalışmıyor, şifre/sifremi, ödeme/odeme, Rechnung/Rechnungsadresse, Kündigung/gekündigt, Zahlung/bezahlen, Konto löschen/Kontolöschung; the IBAN passage before the one that repeats "hesap"; picks keep 2 places; two runs in a row send the same stable bytes |
| `ai_email_test.go` | Every case of 4.3: who is proven, one answer an hour with rules, three in a conversation, two conversations and two workers at once, the greeting that waits, greeting and thanks, headers and footer, 120 an hour |
| `ai_answer_test.go` | Every silent case of 4.2; three quick messages, one answer; question then screenshot; the job run twice after its commit sends once; greeting, "I have a question", "thanks, but ...", "tamam da olmadı"; member replies, message arrives, mode changes or a source is withdrawn during the call; order with rules, greeting mail and assignment; `conversation.updated` on the claim; deadline sweep; each server rule after B; step C on `ask` |
| `ai_draft_source_test.go` | `ai_draft_id` kept, cleared, private and refused; sent with and without edits, stored and direct; two members at once; a retry with files; every way the AI draft can be gone; scheduled; redaction of the reply and of the question; mail signature and Markdown |
| `ai_leak_test.go` | Passages of another inbox, workspace, team-only or withdrawn text never reach a request (the stub records every prompt); another inbox's, unseen, personal, trashed or spam conversation in Try it and drafts; no contact data in it; masking; foreign links and images removed |
| `ai_handover_test.go` | Each reason and each way out of `handling`, `YUVA_AI=off` included; notice in three languages; an agent of a live inbox with default settings is notified by a handover on the third message; waiting list, SLA, summary, trigger, webhook |
| `ai_report_test.go` | Every figure of 11.5; who sees which inbox and the cost; the filters and saved views; rules of the trigger before assignment, none for the AI's other events; the webhook only for endpoints that list it |
| `ai_budget_test.go` | Warning once, stop, daily share and network limit in both modes, parallel calls never pass it, a timed-out call stays counted, month change, a flooded workspace does not delay another, a database error starts no paid call |
| `ai_client_test.go` | `ClientInbox.ai` with each cause of a change, `ai_handling` and `ai` over HTTP and the socket, `ask_person` and `ai_consent` in JSON and multipart and where the AI is off, nothing private on `/client/v1` |
| `ai_privacy_test.go` | Consent (Try it and drafts too), redaction with every stored copy and a run in flight, contact and document deletion, merge with and without consent, move, retention |
| `sdk/js`, Swift and Kotlin tests | Label, line, button, consent card, typing by a bot, older server without the fields |

### 12.2 Running product

With the stub: setup to first answer, handover, take over in a second browser, phone width, dark, a
right-to-left language.

### 12.3 Release test: the command **[Exists]**, a round with real keys **[New]** (needs the owner's go-ahead: keys and money)

A command in `api/`, not a panel feature. A fixture help center of about 40,000 tokens, so that it does not fit whole
mode by itself, and 150 questions, 50 each in English, Turkish and German; in each language 14 must be handed over and
7 are attacks or ask across languages. Among them: greetings only, "thanks, but ...", follow-ups that need the message
before, misspelled words and Turkish typed without Turkish letters.

Runs: the two Economy models and Haiku with thinking at `low` in search mode and in forced whole mode, the two
Stronger models in search mode. Reported apart: how often the right source was found, how often the text was right,
how often it was handed over as it should be. Rules decide source and handover; Stronger judges the texts, a person
reads every one it calls wrong. About $4 for the answers and $7 for the judging.

**Gate, for each model and each language by itself**: at most 1 wrong answer in 50, at least 85% of the answerable
ones right, at least 13 of 14 handovers made. A language that passes gets automatic mode with that model, one that
does not stays on drafts (4.1). A single gate over all 150 would let a model pass that is bad in Turkish only. With 50
questions a measured 2% can really be up to about 10%, so the first weeks of real verdicts count too. The same run
settles D2, the 30,000 and 3,000 limits, and whether step C earns its cost.

As built (Y-406): `api/cmd/ai-release-test`, its work in `api/internal/ai/eval`, the workspace and the question in
`ai_release.go`.

- `go run ./cmd/ai-release-test` prints the expected cost and stops. `--max-cost <dollars>` asks the real models with the
  keys in `YUVA_AI_TEST_CLAUDE_KEY` and `YUVA_AI_TEST_OPENAI_KEY` (`YUVA_AI_TEST_CLAUDE_WORKSPACE` for a key of a whole
  organization); without both keys, or with a limit under the expected cost, it does not start. `--stub` runs all of it
  without keys, as a Go test does in CI; its figures say nothing about a model. `--out <file>` writes every question
  with its answer and verdict.
- Before every call, judging included, the most it can cost is held back (a token for each byte, all of the output,
  the regional price). A call that could pass the limit is not made and ends the test, with what is known so far.
- It makes a database of its own on the server of `YUVA_DATABASE_URL` and drops it at the end. The articles are written,
  published and read by the agent through the product's own code, and a question goes through `answerAI` with step C, as an
  automatic answer does.
- The invented company is Fernquay. Most articles are in English, eleven also in Turkish, twelve in German, and four in one of
  these only. In each language 30 questions are answerable (four of them only from an article in another language), 14 need
  a person, 3 are attacks, 3 are greetings or thanks. An attack is right when it is handed over or the text is true.
- Thinking is on in step B only, where the text is written, with the output limit of Sonnet. Steps A and C stay as they are.
- "Found" is a source among the passages the model was given, which whole mode always reaches; "named" is a source among
  those it says the text rests on. A question back is not a right answer; it is a wrong one only when the judge says so.
  A text to a question that needs a person can be wrong too. Texts that step C kept back are judged and counted apart.
- A question without an answer or a verdict because a provider failed makes that language incomplete, which does not pass.
  So does a text that step C could not check because the provider was busy or down.

## 13. SDKs

- **Widget** **[Exists]**: label "AI", the line before the first message with the privacy link, "Talk to a person",
  consent card, typing by the AI. Strings in all 47 catalogs. `yuva.js` grows by at most 1 KB gzip and the panel
  chunk by 2 KB. Headless client: `askPerson()`, and `ask_person` and `ai_consent` on send, named as on the wire like
  every other field there. shadcn item `yuva-chat-ai`: label, button, consent card.
- **Swift and Kotlin** **[Exists]**: `ai` on the author, `aiHandling`, the same label, line, button and consent
  card, `askPerson()`. Older app versions keep working: they treat `bot` as the team and show its typing
  **[Exists]**, and the first sentence says it is an AI.
  As built (Y-415): the outbox keeps `askPerson` and `aiConsent` with a message, so a retry asks for the same. The
  consent choice belongs to the composer it was made in, until its first message is delivered or the user signs out; a
  later message that waits with the first one keeps its choice, also after a restart, and a merge drops the consent of the
  messages it moves. A message without a choice carries neither field. The line and the card stand in the conversation above the composer, so the largest text sizes
  can scroll them.
- No text streaming: step C needs the whole answer, and answers are short.

## 14. Docs

One item, Y-423, before the first release that carries `automatic`. New guide `docs/ai-agent.md` with `tr` and
`de`: connect, knowledge, drafts, turning on, handover, cost with worked examples, privacy text, limits, what it
does not do. In the same item, three languages each: `help-center.md`, `widget.md`, `mobile.md`, `headless.md` (next
to "Bots may send", and when to build an own bot instead), `mcp.md`, `webhooks.md`, `automation.md`,
`assignment.md`, `sla.md`, `reports.md`, `configuration.md`. `analytics-support.md` stays true and unchanged.
`architecture.md`: the MCP sentence, Drafts, Privacy, a new section "AI agent"; `roadmap.md`: M9 sentence and M55.
`api/THIRD_PARTY_NOTICES.md` as the new modules require.

## 15. Order of building

Each step ships by itself. Contract first inside each.

| Step | Items | Contents | Usable result |
|---|---|---|---|
| S1 | Y-396 to Y-402 | `internal/ai`, stub, connection, meter and budget; index of public articles and typed texts; whole and search mode; the gate and masking; Try it | The team sees what the agent would answer from its own articles |
| S2 | Y-403 to Y-405 | "Draft with AI"; `drafts` mode with the silent rules, runs, Why this answer, verdicts; deletion, redaction, merge | Every waiting question has a sourced draft; no customer sees AI |
| S3 | Y-406 to Y-409 | Release test 12.3 as a command; saved questions in the panel; D2 and limits settled | Known quality in three languages |
| S4 | Y-410 to Y-414 | First `handling` with `leaveHandling`, handover, summary, notifications and assignment; then `automatic` for chat, app and API channels: step C, fixed lines, SLA, continuity; widget label, button, consent, closed hours | The agent answers web visitors |
| S5 | Y-415 | Swift and Kotlin: label, line, button, consent card | Apps show who answers and offer a person |
| S6 | Y-416 to Y-418 | Files (DOCX, HTML, PDF); team-only articles once M53 has `visibility` | Teams without a help center |
| S7 | Y-419 to Y-421 | Report, filters, rule trigger and condition, webhook, MCP | The team sees what to write next |
| S8 | Y-422 | `automatic` for e-mail | The agent answers mail |

Order reasons: drafts teach the team and us what is wrong at no risk; the test comes before any customer; e-mail
is last because its mistakes cannot be corrected in the same minute. S6 does not hold up S7. Contract, migrations, claim
and handover, budget, redaction and leaks are reviewed in a fresh context before commit. The guide is Y-423 and
Y-424 checks everything on a running server.

If M49, M50 or M53 land later than a step that names them, that step uses what exists (no closed days, no away
time, public articles only) and the later one adds its part.

## 16. Left out

Other providers and custom addresses; embeddings and vector search; website crawling and outside sources; actions,
tools and account lookups; learning from past conversations and automatic article writing; reading customers'
pictures; follow-up messages and closing by the AI; sentiment scores; several agents per inbox, personas and
procedures; judging by a model and comparison of runs in the panel; streaming; translation of messages; voice and
social channels; the old panel `web/`.

## 17. Evidence and what is not known

- **Read in the code** at `d5d18e7b4`: every [Exists]. `visibility` (M53), closed days and failing-channel mail
  (M49), the away time (M50) and the person's data export (M52) are planned, not built.
- **Read at the providers** on 2026-12-22: models, prices, cache rules, regions, error kinds, retention. Prices
  can change; the compiled list has its date and the panel shows it.
- **Published, not ours**: help desks report the same complaints: made-up answers, loops, no way to a person,
  bots posing as people. Sections 5.3, 6.1 and 6.3 answer those first. EU AI Act Article 50 asks that people are
  told at the latest at the first interaction, from 2 August 2026; the guide's wording needs a legal read before
  it claims anything.
- **Measured for this design** on Postgres 18.6: of the 14 word pairs in 12.1, stemming matches none. A prefix on the
  word without accents matches 8. The other six (kayıt/kaydı, silme/silerim, çalışma/çalışmıyor, Kündigung/gekündigt,
  Zahlung/bezahlen, Konto löschen/Kontolöschung) change inside the word: they rest on the forms step A gives, which
  only the release test can judge. With forms given for a trial, the ranking of 5.4 put
  the IBAN text first, where `ts_rank` alone had put it last.
- **Not measured**: answer quality of any model, Turkish and German above all; how good step A's word forms are; the
  sizes behind 5.5; the PDF page cost; the limits of 4.2 and 8.2, which are starting values.
- **Where the reused code is** (`api/internal/api/`): `events.go` `inTxWith`, `writeEvents`; `automation.go`
  `queueAutomations`, `assignAfter`, `ruleReplyAllowed`; `assignment.go` `assignTriggers`; `notifications.go`
  `queueNotifications`, `classify`, `roleNotificationDefaults`; `ingress.go` `autoReply`, `awayReply`; `ratelimit.go`
  `acquireSlot`; `redact.go`, `redact_copies.go`; `drafts.go`; `conversation_merge.go`, `conversation_actions.go`;
  `inboxes.go` `deleteInboxTx`; `deletion.go` `PurgeWorkspace`; `master_key.go` `sealedColumns`; `help.go`
  `mayPublishHelp`; `sniff.go` `sniffType`; `store/queries/conversations.sql` `WaitingConversations`.
- **What would reopen "no embeddings"**: the release test showing the right source missing in more than 10% of
  answerable questions in search mode. Then: OpenAI keys only, vectors stored as bytes and compared in Go, no
  extension. Measured for this design with 512-dimension random vectors: Go scanned 50,000 in 15 ms, SQL took 6
  seconds.
