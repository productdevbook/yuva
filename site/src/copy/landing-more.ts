import type { I18n } from "@lingui/core"
import { msg } from "@lingui/core/macro"
import { SLOT } from "./landing"

export function landingMoreCopy(i18n: I18n) {
  const n = SLOT
  return {
    pages: {
      kick: i18n._(msg`Public pages`),
      title: i18n._(msg`Let customers read before they ask.`),
      lead: i18n._(
        msg`The help center, status page, what's new and roadmap are plain HTML pages your server draws; two components add ratings and discussions to your own docs site. All are tied to an inbox: whoever asks still writes to the same team.`
      ),
      page: i18n._(msg`Page`),
      status: {
        tab: i18n._(msg`Status page`),
        p: i18n._(
          msg`Components, incidents, planned maintenance and history. While an incident is open, the chat window and the apps show it before the customer writes.`
        ),
        li: [
          i18n._(msg`The last 60 days, per component`),
          i18n._(msg`Status pushed from your monitoring`),
          i18n._(msg`One answer to all conversations an incident brings`),
        ],
        link: i18n._(msg`Status page guide`),
        h: i18n._(msg`Kuzey Yazılım status`),
        ok: i18n._(msg`All systems operational`),
        outage: i18n._(msg`last 60 days · partial outage today`),
        last: i18n._(msg`last 60 days`),
        incident: i18n._(msg`Kuzey Bulut API: some requests returned 502`),
        incidentBody: i18n._(
          msg`Resolved · ${n} · started at 09:40. Meanwhile the chat window and the apps showed the incident before anyone wrote.`
        ),
      },
      help: {
        tab: i18n._(msg`Help center`),
        p: i18n._(
          msg`Collections and articles in several languages. Searched from the page, from the chat window's home screen and from the team's reply box.`
        ),
        li: [
          i18n._(msg`Searches that found nothing name the next article`),
          i18n._(msg`“Was this helpful?” beside the articles`),
          i18n._(msg`Up to three article cards in a reply`),
        ],
        link: i18n._(msg`Help center guide`),
        h: i18n._(msg`Kuzey Yazılım help center`),
        query: i18n._(msg`delete card`),
        hits: [
          [i18n._(msg`Change or delete a saved card`), i18n._(msg`Payments and billing · Sefer`)],
          [i18n._(msg`A subscription's payment method`), i18n._(msg`Payments and billing`)],
        ],
        colls: [
          [i18n._(msg`Payments and billing`), 12],
          [i18n._(msg`Account and sign-in`), 9],
          [i18n._(msg`The Sefer app`), 14],
        ] as [string, number][],
        articles: i18n._(msg`${n} articles`),
        gapB: i18n._(msg`Searched, not found:`),
        gap: i18n._(msg`“change billing address”, 23 times in the last 30 days. That is the next article.`),
      },
      docs: {
        tab: i18n._(msg`Docs pages`),
        p: i18n._(
          msg`Your docs stay where they are. Two components add ratings and discussions like GitHub Discussions to a page; comments land in the inbox.`
        ),
        li: [
          i18n._(msg`By default a reader's first post goes live once approved`),
          i18n._(msg`Votes and an accepted answer`),
          i18n._(msg`For HTML, Nuxt, React and shadcn`),
        ],
        link: i18n._(msg`Docs pages guide`),
        h: i18n._(msg`API keys`),
        sub: i18n._(msg`Kuzey Bulut docs · on your site, in your design`),
        helpful: i18n._(msg`Was this page helpful?`),
        yes: i18n._(msg`Yes`),
        no: i18n._(msg`No`),
        reader: i18n._(msg`Reader · 3 votes`),
        question: i18n._(msg`Can I tie a key to a single project?`),
        accepted: i18n._(msg`Deniz Aksoy · Kuzey Yazılım · accepted answer`),
        answer: i18n._(msg`Yes: pick the project when you create the key; another project gets 403.`),
      },
      news: {
        tab: i18n._(msg`What's new`),
        p: i18n._(
          msg`Short, dated entries labelled New, Improved or Fixed. A customer who reported a bug sees it fixed where they asked.`
        ),
        li: [
          i18n._(msg`Atom feed`),
          i18n._(msg`Unread count in the chat window`),
          i18n._(msg`A newsletter draft to subscribers, if you like`),
        ],
        link: i18n._(msg`What's new guide`),
        h: i18n._(msg`What's new in Kuzey Bulut`),
        fixed: i18n._(msg`Fixed`),
        added: i18n._(msg`New`),
        improved: i18n._(msg`Improved`),
        e1: i18n._(msg`Fixed the 502 errors the API returned when memory ran out.`),
        e2: i18n._(msg`Dark mode on every screen of the panel.`),
        e3: i18n._(msg`Search is twice as fast.`),
      },
      road: {
        tab: i18n._(msg`Roadmap`),
        p: i18n._(
          msg`Ideas in stages, votes and readers' suggestions. Incoming feedback is linked to an idea; when the idea moves, every linked customer sees it.`
        ),
        li: [
          i18n._(msg`Ideas, Planned, In progress, Shipped`),
          i18n._(msg`On release, one reply to everyone linked, on their own channel`),
          i18n._(msg`A GitHub or Linear issue`),
        ],
        link: i18n._(msg`Roadmap guide`),
        h: i18n._(msg`Kuzey Bulut roadmap`),
        stages: [
          i18n._(msg`Ideas · ${n}`),
          i18n._(msg`Planned · ${n}`),
          i18n._(msg`In progress · ${n}`),
          i18n._(msg`Shipped · ${n}`),
        ],
        ideas: [
          i18n._(msg`A separate API key per project`),
          i18n._(msg`Company name on invoices`),
          i18n._(msg`Error messages in Turkish`),
        ],
        linked: i18n._(msg`Feedback from ${n} customers linked`),
        linkedShort: i18n._(msg`${n} feedback linked`),
      },
    },
    team: {
      kick: i18n._(msg`Team work`),
      title: i18n._(msg`A day in a conversation's life.`),
      lead: i18n._(
        msg`Whose hands Ozan's morning mail passed through, from landing in the inbox until it closed. Tap a line to see the setting that did that work.`
      ),
      slip: i18n._(msg`Routing slip · Ozan Erdem · “The API returns 502 errors”`),
      steps: [
        {
          h: i18n._(msg`E-mail arrived`),
          d: i18n._(msg`destek@kuzeyyazilim.com → Kuzey Bulut inbox`),
          p: i18n._(msg`A conversation opened; the customer installed nothing and wrote as usual.`),
          code: i18n._(msg`channel: e-mail · destek@kuzeyyazilim.com`),
        },
        {
          h: i18n._(msg`Automation rule`),
          d: i18n._(msg`Label “API” added`),
          p: i18n._(
            msg`A rule runs by itself when something happens: it checks conditions, labels, assigns, replies or calls a webhook.`
          ),
        },
        {
          h: i18n._(msg`Automatic assignment`),
          d: i18n._(msg`Fewest open conversations: Deniz Aksoy`),
          p: i18n._(
            msg`By inbox or team; round robin or to whoever has the fewest open conversations, with a cap per person.`
          ),
        },
        {
          h: i18n._(msg`SLA clock started`),
          d: i18n._(msg`First reply in 4 hours: by 13:52`),
          p: i18n._(
            msg`The time counts in the inbox's business hours; it warns before it runs out and says so if it is missed.`
          ),
        },
        {
          h: i18n._(msg`Posted to Slack`),
          d: i18n._(msg`In #support; Deniz wrote in the thread`),
          p: i18n._(
            msg`What is written in the Slack thread becomes a note; a reply starting with !reply goes to the customer.`
          ),
          code: i18n._(msg`a message starting with !reply → reply to the customer`),
        },
        {
          h: i18n._(msg`Note to the team`),
          d: i18n._(msg`Deniz: “@Elif can you write to him?”`),
          p: i18n._(
            msg`The note stays in the conversation and the customer does not see it; whoever is called with @ gets notified.`
          ),
          code: i18n._(msg`note · the customer does not see it`),
        },
        {
          h: i18n._(msg`Reply sent`),
          d: i18n._(msg`SLA met with 18 minutes to spare`),
          p: i18n._(
            msg`The reply goes by e-mail in the same thread. Reports count the first-reply time and the SLA result.`
          ),
        },
        {
          h: i18n._(msg`Webhook`),
          d: i18n._(msg`message.created → Kuzey's server`),
          p: i18n._(msg`A signed request goes to your backend: send a push, match contacts.`),
        },
        {
          h: i18n._(msg`Closed`),
          d: i18n._(msg`Custom field “Product area: API” filled in`),
          p: i18n._(msg`A conversation does not close while a required field is empty.`),
        },
      ],
      devTitle: i18n._(msg`For developers and admins`),
      dev: [
        [
          i18n._(msg`API and OpenAPI 3.1`),
          i18n._(
            msg`Everything the panel does is in /v1; useyuva/api and the Go client are generated from the contract.`
          ),
        ],
        [
          i18n._(msg`Webhooks`),
          i18n._(msg`Standard Webhooks signatures; 2xx within ${n} seconds, retries for about 24 hours.`),
        ],
        [
          i18n._(msg`Identity token`),
          i18n._(msg`Your signed-in user writes under their own name in the chat and the app; HS256.`),
        ],
        [
          i18n._(msg`Single sign-on`),
          i18n._(msg`OpenID Connect or SAML 2.0: Google Workspace, Entra ID, Okta, Keycloak.`),
        ],
        [i18n._(msg`Custom fields`), i18n._(msg`Text, number, date, choice, checkbox; can be required on close.`)],
        [i18n._(msg`Reports`), i18n._(msg`Up to ${n} months; by inbox, channel, label, team or person; CSV.`)],
        [
          i18n._(msg`Slack, GitHub and Linear`),
          i18n._(msg`Reply from Slack; feedback becomes an issue and its state reaches the customer.`),
        ],
      ] as [string, string][],
    },
    server: {
      kick: i18n._(msg`Your own server`),
      title: i18n._(msg`On your own server, in your own language.`),
      lead: i18n._(
        msg`One Docker image and a Postgres. It runs on one machine with Compose and on Kubernetes with Helm; database migrations run by themselves when the server starts. Server and panel under AGPL-3.0, SDKs and API contract under MIT.`
      ),
      path: i18n._(msg`Install path`),
      beta: i18n._(
        msg`Beta: the API may change before 1.0. Read the release notes and take a backup before you update.`
      ),
      guide: i18n._(msg`Installation guide`),
      langs: i18n._(
        msg`The panel, the chat window, the iOS and Android libraries and this site are in ${n} languages. Tap a stamp.`
      ),
      languages: i18n._(msg`Languages`),
    },
    plans: {
      title: i18n._(msg`Start for free.`),
      lead: i18n._(
        msg`Open an account on our server, or run the same code on yours. Every part above is in all three.`
      ),
      hosted: i18n._(msg`Hosted`),
      hostedP: i18n._(msg`We run the server, the updates and the backups.`),
      self: i18n._(msg`Your own server`),
      selfP: i18n._(msg`One Docker image and Postgres; you set the limits.`),
      commercial: i18n._(msg`Commercial license`),
      commercialP: i18n._(msg`The same code, if the AGPL's source-sharing condition does not suit you.`),
      free: i18n._(msg`$0`),
      quote: i18n._(msg`Quote`),
      compare: i18n._(msg`Compare every part by plan`),
    },
    faq: {
      title: i18n._(msg`Asked before installing.`),
      items: [
        [
          i18n._(msg`Does it run on my own server?`),
          i18n._(
            msg`Yes. Yuva runs as one Docker image with a Postgres database; there is a Helm chart for Kubernetes too. Server and panel under AGPL-3.0, SDKs and API contract under MIT.`
          ),
        ],
        [
          i18n._(msg`What happens to my old e-mail and support history?`),
          i18n._(
            msg`You move it from Gmail, Google Workspace, Outlook.com, Microsoft 365, Yandex, iCloud, Zoho, Yahoo, Fastmail, GMX or any IMAP server; from mbox, .eml, Maildir and Google Takeout files; and from Zendesk, Help Scout, Chatwoot, Front, Freshdesk, Intercom and Crisp. Yuva only reads the source.`
          ),
        ],
        [
          i18n._(msg`Can the assistant write to my customer on its own?`),
          i18n._(
            msg`Not by default. A reply the assistant writes stays a draft; someone on the team reads it, edits it and sends it. It sends directly only if you allow that in the workspace, and scheduling a newsletter needs a separate permission.`
          ),
        ],
        [
          i18n._(msg`Do my customers have to install anything?`),
          i18n._(
            msg`No. E-mail is written as always; the chat window opens on your site; the in-app screens are inside your app.`
          ),
        ],
        [
          i18n._(msg`In which languages?`),
          i18n._(msg`The panel, the chat window, the iOS and Android libraries and this site are in ${n} languages.`),
        ],
        [
          i18n._(msg`Is it still in beta?`),
          i18n._(
            msg`Yes. The API may change before 1.0; read the release notes before you update. Database migrations run when the server starts, so take a backup first.`
          ),
        ],
      ] as [string, string][],
    },
    end: {
      title: i18n._(msg`Open your inbox today.`),
      lead: i18n._(
        msg`Connect a product; when the first message arrives, your team answers and your assistant writes the draft.`
      ),
    },
  }
}
