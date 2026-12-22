# AI agent

The AI agent answers customers' questions from your help center and your own texts, or writes drafts your team
sends. It runs on Claude or OpenAI with your own API key: Yuva supplies no model, and you pay the provider.

It is new, and the quality of its answers has not been tested with real models yet. Start with drafts.

## 1. Connect Claude or OpenAI

An owner or admin, signed in to the panel:

1. Create a normal API key at [Claude](https://platform.claude.com/settings/keys) or
   [OpenAI](https://platform.openai.com/api-keys). Admin keys are refused.
2. Open Settings › AI agent, choose the provider, paste the key and Connect. A key for a whole Claude organization also
   asks for the Claude workspace ID. For OpenAI you can choose the region (Worldwide, United States, European Union;
   the last two cost 10% more and need a key of a project made for that region).
3. Set the monthly budget (10 US dollars at first).

The key is tested first, stored encrypted and never shown again. A workspace has one connection. "Test connection"
checks it again; "Remove key" deletes it and the budget, turns every channel off and hands running conversations to
the team. The agents' settings and texts stay.

## 2. Teach it

Each support inbox has its own agent, which answers only from that inbox's knowledge. Set it up under Settings ›
AI agent › the inbox. There are three tabs besides Settings: Knowledge, Try it and Saved questions.

| Source | Customers can be told |
|---|---|
| Published [help center](help-center.md) articles, all languages | Yes |
| Published team-only articles | Only if you choose "Tell customers" on the article; otherwise drafts only |
| Texts you type (title of 3 characters or more, up to 100,000 characters) | You choose for each |
| Files: PDF, Word (.docx), Markdown, plain text, HTML | You choose for each |

Each article has an "AI agent" choice: Use, Do not use or, for a team-only article, Tell customers. When you add a text
or file you choose "Customers may be told" or "Team only", which is used only in drafts. Do not put secrets into
what customers may be told: the agent can repeat it. Unpublished articles, notes, other conversations, saved replies,
contacts and websites are never used.

Files are at most 10 MiB, 100 PDF pages and 400,000 characters. Protected, empty and unreadable files are refused.
Spreadsheets, slides and pictures are not supported. The file is never sent to customers.

**PDFs** are read by your provider, which costs money: the panel shows the expected cost and waits for you to confirm.
A model can misread a price or a date, so a PDF that customers may be told is used only in drafts until an owner or
admin compares the text with the original and presses "The text is right". A failed file shows why and can be tried
again.

**Try it** answers a question, or a real conversation, without sending or storing anything (the call counts towards the
budget). **Saved questions** keep what you expect, at most 200 per inbox; run them again after a change to see what
comes out differently.

## 3. Choose what it does

Under the agent's Channels card, each chat, app and e-mail channel has a mode, one for business hours and one for when
closed.

| Mode | Effect |
|---|---|
| Off | Nothing is written and nothing goes to the provider. |
| Drafts | Every waiting customer message gets a draft. A member sends, edits or discards it; customers see nothing of the agent. |
| Automatic | The agent answers by itself and hands over to the team when it is unsure or the customer asks for a person. |

API channels can use drafts and automatic too, set with `PUT /v1/channels/{channelId}/ai`. Mail inboxes and personal
mailboxes have no agent. Turning on Automatic needs a working key and at least one text customers may be told.
[Draft with AI](#drafts) in the reply box works in every mode.

### Languages

No language has passed a test with any model yet. So on Automatic the agent writes a draft and hands every
conversation over to the team, unless you tick "Answer in other languages too" in the dialog that turns it on. Then it
answers in the customer's language, which we have not tested.

### What it writes and when

On Automatic the agent answers a new customer, while nobody is assigned and nobody of the team has replied since the
conversation was last closed. The first answer starts with "I'm the AI agent of {inbox}. You can ask for a person at
any time." Customers see the name you choose with the label "AI". Up to 3 public articles come as cards. While it
answers, nobody is notified or assigned, and after each answer the conversation is `pending`. It never closes a
conversation.

It stays silent for spam, blocked contacts, the trash, imported history, feedback, automatic mail, forwards and
messages without text, and without consent where you ask for it.

### E-mail

Automatic answers a mail only when all of this holds; otherwise it becomes a draft:

- the sender passed DMARC and the mail was written by a person, not by a list or an automatic system
- it went to this channel alone, with no other recipient and no different Reply-To
- the sender is the contact and nobody else is in the conversation
- no rule has already replied, and nobody of the team or an API key has written since the last close

At most one automatic answer or rule reply goes to a contact in an hour, and at most 3 answers in one conversation.
Each mail ends with "Written by an AI agent. Reply that you want a person and the team will answer." The channel's
automatic greeting waits and is sent only if the agent leaves the mail unanswered. A mail that only greets or thanks
gets no AI text and the team is notified.

## Drafts

"Draft with AI" in the reply box writes an answer to the customer's last message. A draft shows its sources and marks
team-only content. When you send it, the message is yours: it goes under your name, not as AI. Keys and assistants
cannot send an AI draft unless [Bots may send](headless.md#bots-may-send) is on. A newer customer message replaces an
unedited draft; withdrawing a source discards it.

## Handover and Take over

The agent hands a conversation over when the customer asks for a person (in words or with "Talk to a person"), when the
knowledge does not answer, when the question needs an account or an action, when your instructions say so, when it is
unsure, when it does not answer in the language, on a file without text, on a limit, on a provider failure, when the
budget is spent or when it is turned off.

The customer reads "I've passed this to the team. A person will answer here." (your own text per language if you write
one), the team is notified, [assignment](assignment.md) picks a member and the agent writes an internal summary. It
stays out until the conversation is closed.

A member stops the agent at any moment with "Take over" or by replying. In the inbox, the "AI agent" view lists the
conversations it is answering. "Why this answer" on an AI message shows its sources, model and cost, and lets you mark
it wrong.

## Privacy and consent

What goes to your provider, under your own account:

- the last messages of the conversation the agent works on (up to 12)
- your instructions, the inbox's name and description, and the articles and texts it answers from
- the pages of a PDF being read

The contact's name, address, custom fields, notes, labels, other conversations and the files customers send stay in
Yuva. E-mail addresses, card numbers and IBANs in messages are masked. Read what your provider keeps:
[Claude: API and data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention),
[Claude: how long data is stored](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data),
[OpenAI: your data](https://developers.openai.com/api/docs/guides/your-data). Read on 2026-12-22: neither trains on API
data by default; OpenAI keeps abuse logs up to 30 days; Claude's pages say both "not retained by default" and "deleted
within 30 days", so neither is promised here.

**Ask customers first** (under the agent's settings) makes the chat widget and the mobile SDKs ask before the first
message: "Ask the AI agent" or "Talk to a person". Without consent nothing goes to the provider, drafts included.
Nobody can consent by e-mail, so e-mail then gets no AI at all. Add a link to your privacy page there; customers see it
beside "An AI agent answers first."

A paragraph you can adapt for your privacy page. It is not legal advice:

> Our support chat is answered first by an AI agent. Your messages are sent to {provider} to write the answer. Do not
> send passwords or card numbers. You can ask for a person at any time.

## Cost and budget

You pay the provider. The panel shows the current figures: the expected range for 1,000 conversations under the model
choice (Economy or Stronger), after 50 answers your own measured average, what each answer cost, and the month's sum.
It is Yuva's calculation from list prices; the provider's invoice counts.

The figures below are an estimate as of 2026-12-22, for three answers a conversation. "Warm" means all three come
shortly after each other; "cold", as with e-mail, that they do not. "Search" looks up passages; "whole" sends all
knowledge with every answer.

| Model and knowledge | First answer | Next, warm | 1,000 conversations | In Turkish |
|---|---|---|---|---|
| Economy, search | $0.0016 | $0.0009 | $4 to $5 | $5 to $6 |
| Economy, whole, 20,000 tokens | $0.0031 | $0.0007 | $5 to $9 | $6 to $12 |
| Economy, whole, 30,000 tokens | $0.0044 | $0.0008 | $6 to $13 | $8 to $17 |
| `gpt-6.1-terra`, search | $0.0070 | $0.0050 | $17 to $21 | $22 to $27 |
| `gpt-6.1-terra`, whole, 3,000 tokens | $0.0076 | $0.0026 | $13 to $23 | $17 to $30 |
| `claude-sonnet-5-6`, search | $0.016 | $0.013 | $41 to $48 | $51 to $60 |
| `claude-sonnet-5-6`, whole, 3,000 tokens | $0.018 | $0.008 | $34 to $54 | $41 to $67 |

Economy is `claude-haiku-5-5` or `gpt-6-luna`. Turkish text costs about 1.3 times English, German about 1.15.

The budget is a calendar month in UTC, from 1 to 10,000 dollars. No call starts that could pass it. At 80% owners and
admins get a mail; at 100% everything stops, drafts and file reading included, and running conversations go to the team.
Messages from customers may use a fifth of the budget in one day (UTC); what members start does not count against that
share.

## Report

Reports › AI agent shows conversations answered, handed over by reason, closed without a person, what became of the
drafts, ratings beside the team's, answers marked wrong and, for owners and admins, the cost. "Questions without an
answer" lists them, with "Write the missing answer". The API is `GET /v1/ai/report`, up to 13 months.

## Limits

| Limit | Value |
|---|---|
| Answers and drafts for one contact | 30 in 24 hours |
| From one network, not signed in | 60 an hour |
| Per e-mail channel | 120 an hour |
| AI answers in a conversation since the last close | 10 |
| Longest message read | 2,000 characters; an e-mail that does not fit is handed over |
| Instructions | 4,000 characters |
| Agent's name, handover text | 40 and 500 characters |
| Texts and files per inbox | 200, or 50 with open sign-up ([`YUVA_AI_MAX_DOCUMENTS`](configuration.md#ai-agent)) |

If the provider is down or refuses the key or the account, the agent hands over, and owners and admins get a mail and a
notice in the panel.

## What it does not do

It takes no action and has no access to accounts, orders or other systems. It reads no pictures or files customers
send, crawls no website, does not work in mail inboxes or personal mailboxes, and translates nothing. It is not
the webhook bot of [Headless](headless.md#a-bot-that-answers-with-drafts): that one is your code, and
[Bots may send](headless.md#bots-may-send) decides what it may send. The AI agent is part of Yuva and is turned on per
channel, whatever that setting says.

## For your server and API

- Server settings: [`YUVA_AI`, `YUVA_AI_STUB`, `YUVA_AI_MAX_DOCUMENTS`](configuration.md#ai-agent).
- Rules: the trigger `ai_handed_over` and the condition `ai_state` ([Automation](automation.md)).
- Webhook `conversation.ai_handed_over` ([Webhooks](webhooks.md#events)).
- Imports: post old messages with `reopen: false` so they are never answered ([Headless](headless.md#posting-a-customers-message)).
- Assistants: four [MCP tools](mcp.md#tools).
- Your own chat UI: [the contact API](headless.md#your-own-chat-ui).
- All endpoints: [openapi.yaml](../openapi/openapi.yaml) (`/v1/ai`, `/v1/inboxes/{inboxId}/ai`).
