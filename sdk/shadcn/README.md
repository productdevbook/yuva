# Yuva shadcn registry

React components for documentation pages and mailing list sign-up built on [shadcn/ui](https://ui.shadcn.com) primitives and
the headless client from [`useyuva`](../js): discussions like GitHub Discussions and "Was this page
helpful?", and a subscribe form. `npx shadcn add` copies them into your project, so they are your code in your design
system.

```sh
npx shadcn@latest add https://useyuva.com/r/yuva-discussions.json
```

| Item | Type | What |
|---|---|---|
| `yuva-discussions` | block | The list with New, Top and Unanswered tabs, threads, the accepted answer, replies, votes, follow, accept, a composer with preview, reader sign-in. |
| `yuva-discussion-list` | component | A page's threads with sort tabs. |
| `yuva-discussion-thread` | component | One thread with its posts and the reply composer. |
| `yuva-discussion-composer` | component | Markdown composer with Write and Preview tabs, and the sign-in prompt. |
| `yuva-page-feedback` | component | Yes and No page rating. |
| `yuva-subscribe` | component | Mailing list sign-up form with an unticked consent box, or a switch per list for signed-in users. |
| `yuva-chat` | block | Live chat panel: conversation list, thread and composer, with the next opening in the header while the inbox is closed and a slot for the e-mail confirmation card. Built on shadcn's `message`, `bubble`, `message-scroller`, `marker`, `attachment`, `input-group`, `kbd`, `spinner`, `empty` and `item`. |
| `yuva-chat-thread` | component | One conversation with grouped messages, day separators, attachments, typing and a jump-to-latest button. |
| `yuva-chat-composer` | component | Message box with file chips, file drop (on itself, or on the element of `dropArea`), an Enter to send hint and a send button. Shows the channel's pre-chat form. |
| `yuva-chat-ai` | component | `YuvaChatAiLabel` ("AI" beside a name), `YuvaChatAiConsent` (the line before the first message with the privacy link, or a card with "Ask the AI agent" and "Talk to a person" where the inbox asks for consent) and `YuvaChatAskPerson` (the button while the AI agent answers). The thread and the composer use them. |
| `yuva-chat-conversations` | component | The visitor's conversations as rows, with an empty state. |
| `yuva-help` | block | The help center: search, best matches or popular articles, collections, the article view with a Yes and No rating and related articles, and a Message us row. |
| `yuva-help-search` | component | Search field with live results, highlighted words and counted clicks. |
| `yuva-help-article` | component | One article with the rating, a comment after No ("What was missing?"), related articles and Message us. |
| `use-yuva-help` | hook | `useYuvaHelp`, `useYuvaHelpSearch` and `useYuvaHelpArticle`, plus labels and helpers in `lib/yuva-help-utils.tsx`. |
| `yuva-roadmap` | block | A public roadmap board: stage tabs with counts, ideas by top votes with vote buttons, the idea view and Suggest an idea. |
| `yuva-idea` | component | One idea with its stage, vote and replies, built on `yuva-discussion-thread`. |
| `yuva-idea-suggest` | component | The suggest form with similar ideas while the title is typed, built on `yuva-discussion-composer`. |
| `use-yuva-roadmap` | hook | `useRoadmap` and `useIdeas` on the discussion hooks, plus labels in `lib/yuva-roadmap-utils.ts`. |
| `use-yuva-chat` | hook | `useYuvaChat`: session, conversations, one thread over realtime, typing, read state, sending text and files, the details the pre-chat form asks for, and what is typed and not sent yet, kept per conversation in memory (`draft`, `setDraft()`), and the AI agent: `aiFirst`, `aiChoice`, `chooseAi()`, `canAskPerson`, `askPerson()`. |
| `use-yuva-subscribe` | hook | `useYuvaSubscribe`: public lists, form subscribing and the signed-in user's subscriptions. |
| `use-yuva-discussions` | hook | `YuvaDiscussionsProvider` and the hooks, plus labels and helpers in `lib/yuva-utils.ts`. |

Usage, labels and customizing: [Documentation pages › shadcn/ui](../../docs/documentation-pages.md#shadcnui).

## Develop

The sources are in `registry/yuva/` and listed in `registry.json`. Imports use the shadcn aliases
(`@/components/ui/…`, `@/hooks/…`, `@/lib/…`), which `shadcn add` rewrites to the project's own.

```sh
bun install
bun run check   # oxfmt, oxlint, shadcn build into dist/r
```

The website builds the same registry into `site/public/r` (`bun run registry` in `site/`) and serves
it at `/r/<item>.json`. Links between items point at `https://useyuva.com/r/`; the site rewrites
them to its own address. `examples/shadcn-next` is installed from that build and type-checks the
result with `next build`.

## License

MIT
