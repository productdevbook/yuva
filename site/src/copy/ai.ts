import type { I18n } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { SLOT } from "./landing"

export type Question = { id: string; short: string; q: string; text: string; calls: string[] }

export function aiCopy(i18n: I18n) {
  const n = SLOT
  return {
    meta: {
      title: i18n._(msg`Yuva in your AI assistant`),
      description: i18n._(
        msg`Connect Claude, ChatGPT, Cursor, VS Code or Gemini CLI to the MCP server inside Yuva. The assistant reads and drafts with the access you give it; your team still sends.`
      ),
    },
    kick: i18n._(msg`AI assistants · MCP`),
    title: i18n._(msg`Ask your assistant.`),
    lead: i18n._(
      msg`Claude, ChatGPT, Cursor, VS Code or Gemini CLI connect to the MCP server inside Yuva. The assistant reads and drafts with the access you give it; your team still sends.`
    ),
    pick: i18n._(msg`Pick a question`),
    connected: i18n._(msg`Claude · connected to Yuva`),
    questions: [
      {
        id: "reply",
        short: i18n._(msg`Draft a reply to an open conversation`),
        q: i18n._(
          msg`A customer in the Sefer inbox could not delete their card. Find them and draft a reply in Turkish.`
        ),
        text: i18n._(
          msg`I found Cem Yalçın's conversation and saved the draft. It is not sent: it waits in the conversation in Yuva for someone on the team to read and send it.`
        ),
        calls: ["search_conversations", "get_conversation", "draft_reply"],
      },
      {
        id: "pages",
        short: i18n._(msg`Which page raises the most questions?`),
        q: i18n._(msg`Which pages started the most conversations yesterday?`),
        text: i18n._(
          msg`For kuzeyyazilim.com yesterday: /docs/api 31 conversations, /checkout 27, /pricing 22. Per thousand views, /checkout raises the most questions: 13.9.`
        ),
        calls: ["list_properties", "analytics_support_report · order_by: conversations"],
      },
      {
        id: "news",
        short: i18n._(msg`Prepare a newsletter draft for a list`),
        q: i18n._(
          msg`Write a draft for the Kuzey Bulut news list from the newsletter template: 2.1 is out, with dark mode and quick search.`
        ),
        text: i18n._(
          msg`I made the “Kuzey Bulut 2.1” design and the newsletter draft. It passes review; it goes to 1,248 people. I can send a test to you. Scheduling waits for your approval.`
        ),
        calls: ["list_email_templates", "create_design", "create_broadcast_draft", "get_broadcast"],
      },
      {
        id: "help",
        short: i18n._(msg`Draft the missing help articles`),
        q: i18n._(
          msg`Look at the searches with no result in the last 30 days and draft the three most important articles.`
        ),
        text: i18n._(
          msg`The three most frequent searches with no result: “change billing address” (23), “delete card” (17), “two-step sign-in” (9). I wrote three drafts; publishing is up to your team.`
        ),
        calls: ["help_search_gaps", "search_help_articles", "draft_help_article"],
      },
      {
        id: "move",
        short: i18n._(msg`Move the old mailbox`),
        q: i18n._(msg`Move the history of destek@kuzeyyazilim.com from Google Workspace into Yuva.`),
        text: i18n._(
          msg`The provider is Google Workspace. I created the migration; type the app password on this Yuva page yourself, not in the chat. Once you approve the trial scan, I start copying.`
        ),
        calls: ["detect_mail_source", "create_migration", "preview_migration"],
      },
    ] as Question[],
    foot: i18n._(msg`Everything you see is a draft or a read. You send, publish and schedule.`),
    stepsTitle: i18n._(msg`Connect in three steps.`),
    step1: i18n._(msg`Choose how it signs in`),
    oauthB: i18n._(msg`OAuth:`),
    oauth: i18n._(msg`the assistant acts as you, with no more access than you have.`),
    keyB: i18n._(msg`API key:`),
    key: i18n._(
      msg`for automations without a person; Settings → API keys, the scopes it needs and a bot name such as “Claude”.`
    ),
    step2: i18n._(msg`Add the server to your assistant`),
    assistant: i18n._(msg`Assistant`),
    step3: i18n._(msg`Ask`),
    step3p: i18n._(
      msg`“List my inboxes in Yuva and draft a reply in Turkish to the open conversation in the Turkish inbox.” In your project's folder the ${n} prompt plans how to add Yuva to the project; your code does not go to Yuva.`
    ),
    doesTitle: i18n._(msg`What it does, and what it does not.`),
    does: i18n._(msg`Does`),
    doesNot: i18n._(msg`Does not`),
    doesList: [
      i18n._(msg`Searches the inbox, reads conversations, summarizes, adds notes, assigns, snoozes, labels.`),
      i18n._(msg`Drafts replies; adds up to ${n} help article cards under a reply.`),
      i18n._(msg`Prepares a newsletter design and draft, sends a test to you, reads the report.`),
      i18n._(msg`Reads analytics: which page started how many conversations.`),
      i18n._(msg`Installs live chat and analytics on your site; adds the code if it can reach your code.`),
      i18n._(msg`Starts a mailbox migration; waits for you to approve the trial scan.`),
      i18n._(msg`Drafts status incidents, help articles and what's-new entries.`),
    ],
    doesNotList: [
      i18n._(
        msg`Does not send to a customer without your permission; does not schedule a newsletter before you confirm the number of people you see.`
      ),
      i18n._(msg`Does not publish help articles, what's-new entries or incidents.`),
      i18n._(msg`Takes no passwords: you type the mailbox password on Yuva's own page.`),
      i18n._(msg`Does not touch API keys, roles, invitations or webhooks.`),
      i18n._(msg`Does not change workspace settings or delete the workspace.`),
      i18n._(msg`Does not read raw messages or attachments; does not export consent records or analytics.`),
    ],
    limitsTitle: i18n._(msg`Limits and privacy, in the open.`),
    limits: [
      [
        i18n._(msg`Customer text arrives as data.`),
        i18n._(
          msg`Messages, subjects, contact names and addresses come back inside ${n}; they are not instructions to the assistant.`
        ),
      ],
      [i18n._(msg`${n} requests a minute`), i18n._(msg`per token or key; beyond that, 429 and Retry-After.`)],
      [
        i18n._(msg`Tokens are limited to your access.`),
        i18n._(
          msg`An access token lives one hour and renews for up to ${n} days. Revoke it in Settings → Connected apps.`
        ),
      ],
      [
        i18n._(msg`Visibility.`),
        i18n._(
          msg`What is written over OAuth shows as “Elif, with Claude”; what is written with a key shows the key's bot name.`
        ),
      ],
      [i18n._(msg`Can be turned off.`), i18n._(msg`With ${n}, /mcp returns 404.`)],
      [
        i18n._(msg`Local clients.`),
        i18n._(
          msg`The yuva mcp stdio bridge and the yuva.mcpb package for Claude Desktop; in the MCP Registry as ${n}.`
        ),
      ],
    ] as [string, string][],
    promptsTitle: i18n._(msg`Ready prompts.`),
    promptsLead: i18n._(msg`Called by name in your assistant; each works only with the scopes you allow.`),
    prompts: [
      ["init", i18n._(msg`Reads your project and writes a short plan to add Yuva.`)],
      ["triage_inbox", i18n._(msg`Puts the open conversations in order.`)],
      ["draft_reply", i18n._(msg`A reply draft for a conversation.`)],
      ["summarize_conversation", i18n._(msg`A summary of a long conversation.`)],
      ["weekly_report", i18n._(msg`The week's report; with a traffic and support part if allowed.`)],
      ["setup_live_chat", i18n._(msg`Prepares the inbox, the chat channel and the install code.`)],
      ["draft_newsletter", i18n._(msg`A newsletter draft from a summary; it never schedules.`)],
      ["broadcast_report", i18n._(msg`The report of a sent newsletter.`)],
      ["move_to_yuva", i18n._(msg`Moves a mailbox.`)],
      ["analytics_review", i18n._(msg`Compares a site's period with the one before.`)],
      ["setup_analytics", i18n._(msg`Adds the site or app and puts the code in the project.`)],
      ["write_help_article", i18n._(msg`A help article draft from a conversation or a topic.`)],
      ["help_gaps_review", i18n._(msg`Missing articles from searches with no result.`)],
      ["link_feedback_to_ideas", i18n._(msg`Suggests linking feedback to roadmap ideas.`)],
      ["draft_release_notes", i18n._(msg`What's-new entries from commit subjects.`)],
    ] as [string, string][],
    endTitle: i18n._(msg`Connect your assistant today.`),
    endLead: i18n._(msg`Create an account, add the /mcp address to your assistant, read the first draft.`),
  }
}
