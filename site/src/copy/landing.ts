import type { I18n } from "@lingui/core"
import { msg } from "@lingui/core/macro"

export const SLOT = "\u0001"
export const SLOT2 = "\u0002"

export function landingCopy(i18n: I18n) {
  const n = SLOT
  const name = SLOT2
  const init = SLOT
  const range = SLOT
  return {
    meta: {
      title: i18n._(msg`Yuva · every road to your customer`),
      description: i18n._(
        msg`Yuva brings e-mail, live chat on your site and messages inside your apps into one inbox for your team, with newsletters, analytics, status and help pages, migration and AI assistants on the same open-source server.`
      ),
    },
    hero: {
      title: i18n._(msg`Every road to your customer.`),
      lead: i18n._(
        msg`Yuva brings e-mail, live chat on your site and messages inside your apps into one inbox for your team. Newsletters, analytics, status and help pages, migration and AI assistants run on the same server.`
      ),
      selfHost: i18n._(msg`Install on your own server`),
      small: i18n._(msg`Open source · one Docker image and Postgres · ${n} languages`),
      rack: i18n._(msg`Yuva's parts, a day at Kuzey Yazılım`),
      email: i18n._(msg`E-mail`),
      chat: i18n._(msg`Live chat`),
      apps: i18n._(msg`iOS and Android`),
      waiting: i18n._(msg`${n} waiting`),
      mcp: i18n._(msg`Assistants · MCP`),
      mcpNote: i18n._(msg`Claude writes drafts`),
      news: i18n._(msg`Newsletters`),
      subscribers: i18n._(msg`${n} subscribers`),
      analytics: i18n._(msg`Analytics`),
      visitors: i18n._(msg`${n} visitors yesterday`),
      migration: i18n._(msg`Migration`),
      fromZendesk: i18n._(msg`${n} conversations from Zendesk`),
      pages: i18n._(msg`Status and help`),
      resolved: i18n._(msg`API incident resolved`),
      team: i18n._(msg`Team work`),
      teamNote: i18n._(msg`Assignment, SLA, Slack`),
      server: i18n._(msg`Your own server`),
      serverNote: i18n._(msg`Docker or Helm`),
      from: i18n._(msg`Where they wrote from:`),
      all: i18n._(msg`All`),
      inApp: i18n._(msg`In-app`),
      hint: i18n._(msg`Tap a letter: it gets answered and the count on the rack drops.`),
      waitingStamp: i18n._(msg`WAITING`),
      sent: i18n._(msg`Reply sent ${n}`),
      labelWait: i18n._(msg`${name}, waiting ${n}`),
      labelDone: i18n._(msg`${name}, answered`),
      subjects: {
        merve: i18n._(msg`My booking shows as cancelled`),
        cem: i18n._(msg`I can't delete my saved card`),
        ozan: i18n._(msg`The API returns 502 errors`),
        riza: i18n._(msg`Records disappeared when the period changed`),
        daniel: i18n._(msg`The shared route link opens empty`),
        huseyin: i18n._(msg`3 of 12 vehicles are missing from the map`),
      },
    },
    email: {
      kick: i18n._(msg`E-mail and team mail`),
      title: i18n._(msg`The reply goes back the way it came.`),
      lead: i18n._(
        msg`Your team reads every conversation in one place, like a chat. Yuva knows which road the reply takes. Switch the channel on the right.`
      ),
      ownB: i18n._(msg`From your own address.`),
      own: i18n._(
        msg`Mail to ${n} opens a conversation; the reply goes out in the same thread through the channel's own SMTP account.`
      ),
      teamB: i18n._(msg`Team mail.`),
      team: i18n._(
        msg`Shared mailboxes such as sales@ and billing@, and everyone's personal mailbox; a personal mailbox is read only by its owner and the people they allow.`
      ),
      checkB: i18n._(msg`Delivery check.`),
      check: i18n._(msg`The channel sends itself a test mail and reads the result:`),
      passed: i18n._(msg`PASSED`),
      guide: i18n._(msg`Read the e-mail guide`),
      switch: i18n._(msg`Where the customer wrote from`),
      noteBy: i18n._(msg`note to the team, the customer does not see it`),
      draftBy: i18n._(msg`Draft · Deniz, with Claude`),
      reviewing: i18n._(msg`Elif is reviewing`),
      reply: i18n._(msg`reply`),
      sentStamp: i18n._(msg`SENT`),
      papers: {
        mail: {
          channel: i18n._(msg`e-mail`),
          msg: i18n._(msg`Since 09:40 a third of our API requests return 502. Our checkout page is affected too.`),
          note: i18n._(
            msg`api-2 ran out of memory. I moved it to 8 GB, no errors since 13:30. @Elif can you write to him?`
          ),
          draft: i18n._(msg`Hello Ozan, the api-2 server had run out of memory…`),
          reply: i18n._(
            msg`Hello Ozan, api-2 had run out of memory; we raised it to 8 GB and there have been no errors since 13:30. Nothing needs to change on your side.`
          ),
          via: i18n._(msg`Ozan sees the reply in his own mailbox, in the same thread.`),
          stamp: i18n._(msg`BY E-MAIL`),
        },
        chat: {
          channel: i18n._(msg`live chat`),
          msg: i18n._(msg`My booking shows as cancelled, but I didn't cancel it. It's for December 27.`),
          note: i18n._(
            msg`The payment provider confirmed late and the booking came back. Elif, can you let Merve know?`
          ),
          draft: i18n._(msg`Hello Merve, your booking is confirmed again…`),
          reply: i18n._(
            msg`Hello Merve, the payment confirmation came late, so the booking showed as cancelled for a while. It is confirmed now; your December 27 booking is in place.`
          ),
          via: i18n._(msg`The reply appears in the chat window Merve opened on the site.`),
          stamp: i18n._(msg`IN CHAT`),
        },
        app: {
          channel: i18n._(msg`iOS app`),
          msg: i18n._(msg`3 of 12 vehicles are missing from the map. Screenshot attached. Version 4.2, iPhone 15.`),
          note: i18n._(
            msg`Vehicles whose location permission is “while using the app” don't show. Elif, can you write?`
          ),
          draft: i18n._(msg`Hello Hüseyin, the location permission of the three missing vehicles…`),
          reply: i18n._(
            msg`Hello Hüseyin, the phones of the three missing vehicles have location permission set to “while using the app”. Set it to “always” and they come back on the map.`
          ),
          via: i18n._(msg`A notification goes to his phone; tapping it opens this conversation.`),
          stamp: i18n._(msg`BY PUSH`),
        },
      },
    },
    channels: {
      kick: i18n._(msg`Live chat`),
      kick2: i18n._(msg`iOS and Android`),
      title: i18n._(msg`One line on your site, one package in your app.`),
      lead: i18n._(
        msg`The chat window and the in-app screens are Yuva's own; below are real screenshots. Pick an install and the screen it gives appears beside it.`
      ),
      webAlt: i18n._(msg`Yuva's chat window open on a website: a visitor's question and the team's answer.`),
      iosAlt: i18n._(msg`Yuva's conversation screen inside an iOS app.`),
      androidAlt: i18n._(msg`Yuva's conversation screen inside an Android app.`),
      webNote: i18n._(msg`Web: the chat window open on ${n}.`),
      iosNote: i18n._(msg`iOS: the SwiftUI conversation screen.`),
      androidNote: i18n._(msg`Android: the Jetpack Compose screens.`),
      install: i18n._(msg`Install`),
      scriptTag: i18n._(msg`Script tag`),
      needs: i18n._(msg`Needs`),
      gives: i18n._(msg`Gives`),
      tabs: {
        html: {
          req: i18n._(msg`A live chat channel and your allowed addresses. The key (yuva_pk_…) is not a secret.`),
          gets: i18n._(
            msg`A floating button and the chat window: files, pasted images, a screenshot of the page, typing indicator, “Seen”.`
          ),
          link: i18n._(msg`Chat window guide`),
        },
        npm: {
          req: i18n._(msg`A bundler. Give the <yuva-chat> element the server attribute.`),
          gets: i18n._(
            msg`The same window; useyuva also gives a client that runs outside the browser (Node 22+, Bun, Deno).`
          ),
          link: i18n._(msg`JavaScript SDK`),
        },
        react: {
          req: i18n._(msg`React 18 or later.`),
          gets: i18n._(msg`Your own chat screen: useConversations and useMessages update live.`),
          link: i18n._(msg`React hooks`),
        },
        nuxt: {
          req: i18n._(msg`Nuxt (Vue). The setting is made once in nuxt.config.`),
          gets: i18n._(
            msg`The YuvaChat, YuvaPageFeedback, YuvaDiscussions and YuvaSubscribe components, and identity and webhook routes on the server.`
          ),
          link: i18n._(msg`Nuxt module`),
        },
        shadcn: {
          req: i18n._(msg`A React project with shadcn/ui.`),
          gets: i18n._(
            msg`The chat panel's code is copied into your project: conversation list, conversation and composer, in your design system.`
          ),
          link: i18n._(msg`shadcn components`),
        },
        swift: {
          req: i18n._(msg`iOS 17 or macOS 14. An app channel (yuva_pk_…).`),
          gets: i18n._(
            msg`SwiftUI conversation list, conversation with attachments, feedback form, shake to send feedback, push.`
          ),
          link: i18n._(msg`Mobile SDK guide`),
        },
        kotlin: {
          req: i18n._(msg`minSdk 26. Imports: dev.yuva and dev.yuva.ui.`),
          gets: i18n._(
            msg`Jetpack Compose conversation list, conversation, feedback form, shake to send feedback, push.`
          ),
          link: i18n._(msg`Mobile SDK guide`),
        },
      },
      homeTitle: i18n._(msg`On the window's home screen`),
      homeLead: i18n._(msg`Each one opens when the inbox has what it needs.`),
      home: [
        i18n._(msg`Who is online`),
        i18n._(msg`Feedback`),
        i18n._(msg`Status`),
        i18n._(msg`Subscribe to updates`),
        i18n._(msg`Help center`),
        i18n._(msg`Roadmap`),
        i18n._(msg`What's new`),
      ],
      appTitle: i18n._(msg`Inside your app`),
      appLead: i18n._(msg`SwiftUI and Jetpack Compose screens, ready.`),
      app: [
        i18n._(msg`Conversation list`),
        i18n._(msg`Conversation with attachments`),
        i18n._(msg`Feedback form`),
        i18n._(msg`Shake to send feedback`),
        i18n._(msg`Push notification`),
        i18n._(msg`Newsletter subscriptions`),
      ],
    },
    mcp: {
      kick: i18n._(msg`AI assistants · MCP`),
      title: i18n._(msg`The assistant writes, your team sends.`),
      lead: i18n._(
        msg`Yuva has an MCP server inside. Your assistant searches the inbox, reads conversations, leaves notes and drafts replies; it prepares newsletter drafts, reads analytics and does the setup. Someone on your team presses Send.`
      ),
      assistant: i18n._(msg`Assistant`),
      page: i18n._(msg`Assistants page`),
      notes: {
        cc: i18n._(
          msg`With OAuth the assistant works on your behalf, with your permissions. For automation, an API key: ${n}.`
        ),
        claude: i18n._(
          msg`It needs a public https address. On a private server, open the yuva.mcpb bundle that comes with each release in Claude Desktop.`
        ),
        gpt: i18n._(msg`OAuth only. It needs a public https address.`),
        cursor: i18n._(msg`Add headers for an API key.`),
        vscode: i18n._(msg`Or "type": "http" and url in .vscode/mcp.json.`),
        gemini: i18n._(msg`--header for an API key.`),
      },
      to: i18n._(msg`Deniz Aksoy · to Claude`),
      ask: i18n._(
        msg`There was a customer in the Sefer inbox who couldn't delete their card. Find them and write a reply draft in Turkish.`
      ),
      search: i18n._(msg`search_conversations · "card" · Sefer · open`),
      found: i18n._(
        msg`I found a conversation: Cem Yalçın, “I can't delete my saved card”, waiting 4 h 25 min. Reading it.`
      ),
      saved: i18n._(
        msg`I saved the draft in the conversation. It was not sent; someone on the team will read and send it.`
      ),
      draftHead: i18n._(msg`Draft in Yuva · Deniz, with Claude`),
      forCem: i18n._(msg`for Cem Yalçın`),
      draft: i18n._(
        msg`Hello Cem, first add the new card and make it the default; then the old card can be deleted. Your subscription continues.`
      ),
      sendAs: i18n._(msg`Send as Elif`),
      edit: i18n._(msg`Edit`),
      edited: i18n._(msg`reply, with one sentence edited`),
      reply: i18n._(
        msg`Hello Cem, first add the new card and make it the default; then you can delete the old card. Your subscription continues without a break.`
      ),
      steps: [
        i18n._(msg`Send to Claude`),
        i18n._(msg`Let it save the draft`),
        i18n._(msg`Elif sends`),
        i18n._(msg`Start over`),
      ],
      step: i18n._(msg`Step ${n} / 4`),
      groups: {
        conversations: i18n._(msg`Conversations`),
        news: i18n._(msg`Newsletters and lists`),
        analytics: i18n._(msg`Analytics`),
        pages: i18n._(msg`Status, help, roadmap`),
        migration: i18n._(msg`Migration`),
        setup: i18n._(msg`Setup`),
      },
      initPrompt: i18n._(msg`and the ${init} prompt`),
      guard: [
        i18n._(msg`Replies are drafts. The assistant sends on its own only if the workspace allows it.`),
        i18n._(msg`What the customer wrote arrives inside ${n}: as data, not as instructions.`),
        i18n._(
          msg`It cannot touch API keys, roles, webhooks or passwords, and cannot change workspace settings. ${n} requests a minute.`
        ),
      ],
    },
    news: {
      kick: i18n._(msg`Newsletters, lists and templates`),
      title: i18n._(msg`Write a letter to your list.`),
      lead: i18n._(
        msg`A newsletter, product news or an announcement to subscribers who opted in. Start from a ready template; the designer turns it into HTML that works in mail programs, plain text and dark mode.`
      ),
      templates: i18n._(msg`Templates`),
      subject: i18n._(msg`Subject: ${n}`),
      footer: i18n._(msg`Kuzey Yazılım A.Ş. · postal address · trade register no. · Unsubscribe · Your preferences`),
      tpl: {
        newsletter: {
          n: i18n._(msg`Newsletter`),
          band: i18n._(msg`December from Kuzey`),
          h: i18n._(msg`What happened at Kuzey in December`),
          cta: i18n._(msg`Read the posts`),
          subject: i18n._(msg`Kuzey Yazılım · December newsletter`),
        },
        product: {
          n: i18n._(msg`Product update`),
          band: "Kuzey Bulut 2.1",
          h: i18n._(msg`Dark mode and fast search are here`),
          cta: i18n._(msg`See what's new`),
          subject: i18n._(msg`Kuzey Bulut 2.1 is out`),
        },
        announcement: {
          n: i18n._(msg`Announcement`),
          band: i18n._(msg`Planned maintenance`),
          h: i18n._(msg`Sefer is under maintenance on December 31, 02:00–04:00`),
          cta: i18n._(msg`Status page`),
          subject: i18n._(msg`Sefer maintenance notice`),
        },
        welcome: {
          n: i18n._(msg`Welcome`),
          band: "Defterdar",
          h: i18n._(msg`Welcome to Defterdar`),
          cta: i18n._(msg`First steps`),
          subject: i18n._(msg`Welcome`),
        },
        event: {
          n: i18n._(msg`Event`),
          band: i18n._(msg`Kuzey Meetup`),
          h: i18n._(msg`January 14, Ankara: let's talk about the roadmap together`),
          cta: i18n._(msg`Save a seat`),
          subject: i18n._(msg`Let's meet on January 14`),
        },
        digest: {
          n: i18n._(msg`Digest`),
          band: i18n._(msg`The week in brief`),
          h: i18n._(msg`Three new things and one fix this week`),
          cta: i18n._(msg`Read them all`),
          subject: i18n._(msg`The week in brief`),
        },
      },
      review: i18n._(msg`Review before sending`),
      list: i18n._(msg`List`),
      listValue: i18n._(msg`Kuzey Bulut news · ${n} subscribers`),
      identity: i18n._(msg`Sender identity (legal name, postal address)`),
      dkim: i18n._(msg`DKIM signature with your sending domain`),
      unsub: i18n._(msg`Unsubscribe headers signed`),
      ok: i18n._(msg`OK`),
      pace: i18n._(msg`Pace`),
      paceValue: i18n._(msg`${n} mails a second`),
      after: i18n._(msg`After sending · newsletter of ${n}`),
      sent: i18n._(msg`sent`),
      clicked: i18n._(msg`clicked`),
      left: i18n._(msg`unsubscribed`),
      replied: i18n._(msg`replied`),
      facts: [
        i18n._(msg`A reply to a newsletter becomes a conversation in the inbox.`),
        i18n._(msg`Double opt-in is the default; every consent record can be exported.`),
        i18n._(msg`Triggered e-mails: when someone joins a list or an attribute changes, after the delay you set.`),
      ],
      guide: i18n._(msg`Newsletter guide`),
      gallery: i18n._(msg`Template gallery`),
    },
    analytics: {
      site: i18n._(msg`kuzeyyazilim.com and apps`),
      daily: i18n._(msg`${range} · daily visitors`),
      total: i18n._(msg`${n} visitors`),
      platform: i18n._(msg`Platform`),
      all: i18n._(msg`All`),
      chart: i18n._(msg`Daily visitors and conversations, ${range}`),
      support: i18n._(msg`Show support load: conversations a day`),
      page: i18n._(msg`Page · yesterday`),
      views: i18n._(msg`views`),
      conversations: i18n._(msg`conversations`),
      per: i18n._(msg`per ${n}`),
      paths: {
        checkout: i18n._(msg`/checkout`),
        docs: i18n._(msg`/docs/api`),
        pricing: i18n._(msg`/pricing`),
      },
      kick: i18n._(msg`Analytics`),
      title: i18n._(msg`Which page raises questions?`),
      lead: i18n._(
        msg`It counts your site and apps without cookies; connect a site to an inbox and it puts the conversations opened from each page next to that page.`
      ),
      does: i18n._(msg`Does`),
      doesNot: i18n._(msg`Does not`),
      rows: [
        [
          i18n._(msg`Counts page views, sources, devices, goals and funnels`),
          i18n._(msg`Sets no cookie and writes nothing to the device`),
        ],
        [i18n._(msg`Shortens the IP (/24, /48), finds the place, forgets it`), i18n._(msg`Stores no IP address`)],
        [i18n._(msg`Counts screens, events and revenue on iOS and Android`), i18n._(msg`Uses no advertising ID`)],
        [i18n._(msg`Counts a visitor once a day`), i18n._(msg`Sends nothing when Do Not Track or GPC is on`)],
      ],
      guide: i18n._(msg`Analytics guide`),
    },
    migration: {
      kick: i18n._(msg`Migration`),
      title: i18n._(msg`Your old inbox stays as it is.`),
      lead: i18n._(
        msg`Copy the history of the inbox you answer today into Yuva, then forward its mail. Yuva only reads the old one; your team keeps working meanwhile. Pick your source.`
      ),
      mailboxes: i18n._(msg`Mailboxes · ${n}`),
      helpdesks: i18n._(msg`Help desks · ${n}`),
      files: i18n._(msg`Export files · ${n}`),
      otherImap: i18n._(msg`Other IMAP`),
      how: i18n._(msg`How it connects`),
      what: i18n._(msg`What comes over`),
      auth: {
        app: i18n._(msg`App password, over IMAP`),
        microsoft: i18n._(msg`Sign in with Microsoft; no password`),
        icloud: i18n._(msg`App-specific password, over IMAP`),
        imap: i18n._(msg`Server address and password`),
        signIn: i18n._(msg`Sign in with ${name}`),
        chatwoot: i18n._(msg`An admin's access token and the account number`),
        apiToken: i18n._(msg`API token`),
        freshdesk: i18n._(msg`API key and your subdomain`),
        accessToken: i18n._(msg`Access token`),
        crisp: i18n._(msg`Website token`),
        file: i18n._(msg`File upload; no access to any account`),
        zip: i18n._(msg`File upload in a zip; no access to any account`),
      },
      whatMail: i18n._(msg`Messages in the folders you pick, both directions, threaded into conversations.`),
      whatDesk: i18n._(
        msg`Tickets or conversations with their messages; then your support address is forwarded to Yuva.`
      ),
      whatFile: i18n._(msg`The messages in the file. For very large mailboxes and programs without IMAP.`),
      steps: [
        i18n._(msg`Connect`),
        i18n._(msg`Approve the trial scan`),
        i18n._(msg`Copying starts; the team keeps working`),
        i18n._(msg`Forward the mail to Yuva`),
        i18n._(msg`Finish the migration`),
      ],
      noteMail: i18n._(
        msg`Folders open read-only (EXAMINE), messages are fetched without being marked read (BODY.PEEK); any command that writes is stopped before it is sent.`
      ),
      noteDesk: i18n._(msg`Yuva only reads the source; it changes nothing there.`),
      noteFile: i18n._(msg`Yuva connects to no account; it reads only the file you upload.`),
      guide: i18n._(msg`${name} guide`),
      stamp: [i18n._(msg`AT THE SOURCE`), i18n._(msg`NO`), i18n._(msg`CHANGES`)],
    },
  }
}

export type LandingCopy = ReturnType<typeof landingCopy>
