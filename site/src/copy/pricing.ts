import type { I18n } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { SLOT } from "./landing"

export function pricingCopy(i18n: I18n) {
  const n = SLOT
  return {
    meta: {
      title: i18n._(msg`Yuva pricing · hosted, your own server or a commercial license`),
      description: i18n._(
        msg`Open a free account on our server or run the same open-source code on yours. Every part of Yuva, from e-mail to MCP, compared across hosted, self-hosted and a commercial license.`
      ),
    },
    lead: i18n._(
      msg`Open an account on our server, or run the same code on yours. Every part from e-mail to MCP is on both roads; the difference is who runs the server.`
    ),
    title: i18n._(msg`Every part, three ways.`),
    sub: i18n._(msg`The code is the same. What changes is who runs the server and who sets the limits.`),
    filter: i18n._(msg`Part`),
    table: i18n._(msg`Comparison of the plans`),
    groups: {
      ch: i18n._(msg`Channels`),
      ai: i18n._(msg`Assistants`),
      bc: i18n._(msg`Newsletters and analytics`),
      pg: i18n._(msg`Public pages`),
      tm: i18n._(msg`Team and developers`),
      mg: i18n._(msg`Migration`),
      sv: i18n._(msg`Server and license`),
    },
    tabs: {
      all: i18n._(msg`All`),
      pg: i18n._(msg`Pages`),
      tm: i18n._(msg`Team`),
      sv: i18n._(msg`Server`),
    },
    yes: i18n._(msg`Yes`),
    same: i18n._(msg`Same`),
    yours: i18n._(msg`You decide`),
    rows: {
      email: [i18n._(msg`E-mail`), i18n._(msg`your own address, your own SMTP account`)],
      team: [i18n._(msg`Team mail`), i18n._(msg`sales@, billing@ and personal mailboxes`)],
      chat: [i18n._(msg`Live chat`), "<yuva-chat>, React, Vue, shadcn"],
      sdk: [i18n._(msg`iOS and Android SDK`), "YuvaKit · dev.yuva, MIT"],
      push: [i18n._(msg`Push notifications`), i18n._(msg`APNs and FCM`)],
      pushHosted: i18n._(msg`Your app or Yuva sends them`),
      mcp: [i18n._(msg`MCP server`), "Claude, ChatGPT, Cursor, VS Code, Gemini CLI"],
      mcpSelf: i18n._(msg`Yes; claude.ai and ChatGPT need a public https address`),
      send: [i18n._(msg`The assistant sends on its own`), i18n._(msg`directly instead of a draft`)],
      sendHosted: i18n._(msg`Off; the workspace turns it on`),
      lists: [i18n._(msg`Newsletters and lists`), i18n._(msg`double opt-in, consent records, triggered e-mails`)],
      listsHosted: i18n._(msg`Once the workspace is approved`),
      listsSelf: i18n._(msg`With your channel's SMTP account`),
      designer: [i18n._(msg`E-mail designer`), i18n._(msg`${n} templates; English, Turkish, German`)],
      events: [i18n._(msg`Analytics events`), i18n._(msg`web, iOS, Android, server`)],
      eventsHosted: i18n._(msg`${n} a month`),
      eventsSelf: i18n._(msg`You decide; 0 is no limit`),
      sites: [i18n._(msg`Analytics sites`), i18n._(msg`per workspace`)],
      help: [i18n._(msg`Help center`), i18n._(msg`collections, several languages`)],
      status: [i18n._(msg`Status page`), i18n._(msg`components, incidents, maintenance`)],
      docs: [i18n._(msg`Docs pages`), i18n._(msg`ratings and discussions`)],
      news: [i18n._(msg`What's new and roadmap`), i18n._(msg`Atom feed, votes`)],
      work: [i18n._(msg`Assignment, automation, SLA`), i18n._(msg`custom fields, saved replies`)],
      reports: [i18n._(msg`Reports`), i18n._(msg`up to ${n} months, CSV`)],
      trackers: [i18n._(msg`GitHub and Linear`), i18n._(msg`an issue from feedback`)],
      api: [i18n._(msg`API, webhooks, identity token`), "OpenAPI 3.1, Standard Webhooks"],
      sso: [i18n._(msg`Single sign-on`), "OpenID Connect, SAML 2.0"],
      migrate: [i18n._(msg`Mailboxes and help desks`), i18n._(msg`11 mailboxes, 7 help desks, 4 file types`)],
      price: i18n._(msg`Price`),
      server: i18n._(msg`Server`),
      serverHosted: i18n._(msg`Ours`),
      serverSelf: i18n._(msg`Yours: a Docker image and Postgres, Helm if you like`),
      serverCommercial: i18n._(msg`Yours`),
      updates: i18n._(msg`Updates and backups`),
      updatesHosted: i18n._(msg`We do them`),
      updatesSelf: i18n._(msg`You do them; migrations run at start`),
      updatesCommercial: i18n._(msg`You do them`),
      languages: [i18n._(msg`Languages`), i18n._(msg`panel, window, SDKs`)],
      license: i18n._(msg`License`),
      licenseOpen: i18n._(msg`Server AGPL-3.0, SDKs MIT`),
      licenseCommercial: i18n._(msg`Commercial license; SDKs MIT`),
    },
    faqTitle: i18n._(msg`Asked before paying.`),
    faq: [
      [
        i18n._(msg`Is there a limit on my own server?`),
        i18n._(
          msg`You set the limits. The analytics event limit changes with YUVA_ANALYTICS_MONTHLY_EVENTS (${n} a month by default; 0 sets no limit), and the number of sites with YUVA_ANALYTICS_PROPERTIES_PER_WORKSPACE (50 by default).`
        ),
      ],
      [
        i18n._(msg`Why is there a commercial license?`),
        i18n._(
          msg`The AGPL asks you to share the source of a server you changed when you offer it over a network. If that does not suit you: since every contribution is made under the CLA, Yuva can also be licensed commercially.`
        ),
      ],
      [
        i18n._(msg`Can I use the SDKs in my closed-source app?`),
        i18n._(
          msg`Yes. The JavaScript, Swift and Kotlin libraries, the shadcn components and the API contract are under MIT; the AGPL's condition does not reach them.`
        ),
      ],
      [
        i18n._(msg`Which account sends the newsletters?`),
        i18n._(
          msg`Always the SMTP account of your e-mail channel, or a separate account for newsletters if you like. On a server someone else runs, a new workspace may need approval before it sends newsletters.`
        ),
      ],
    ] as [string, string][],
    endTitle: i18n._(msg`Connect your first product today.`),
    endLead: i18n._(msg`Create an account or install on your own server; the code is the same.`),
  }
}
