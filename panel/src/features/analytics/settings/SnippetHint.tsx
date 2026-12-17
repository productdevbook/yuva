import { Trans } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import type { SnippetTab } from "@/features/analytics/settings/snippets"
import { useSession } from "@/lib/session"

export function SnippetHint({ tab }: { tab: SnippetTab }) {
  const { canManage } = useSession()
  switch (tab) {
    case "html":
      return (
        <Trans>
          Put the script in the head of every page. It counts page views, also when a single-page app changes the
          address, and stores nothing on the visitor’s device.
        </Trans>
      )
    case "react":
      return (
        <Trans>
          Render the component once, in the root layout. It renders nothing; useYuvaAnalytics() gives the methods
          anywhere below it.
        </Trans>
      )
    case "nuxt":
      return (
        <Trans>
          The module adds a client plugin and the useYuvaAnalytics() composable. NUXT_PUBLIC_YUVA_ANALYTICS_KEY
          overrides the key at runtime.
        </Trans>
      )
    case "other":
      return <Trans>Call it once in the browser. During server rendering it does nothing.</Trans>
    case "swift":
      return (
        <Trans>
          Add the YuvaAnalytics library of the Yuva package and configure it once at launch. .yuvaScreen counts a
          SwiftUI screen; in UIKit, call YuvaAnalytics.screen when a screen appears. Without a connection, events wait
          on the device for up to 72 hours and arrive with their own times.
        </Trans>
      )
    case "kotlin":
      return (
        <Trans>
          Add yuva-analytics from JitPack and configure it once in Application.onCreate. TrackScreen counts a Compose
          screen. Without a connection, events wait on the device for up to 72 hours and arrive with their own times.
        </Trans>
      )
    case "go":
      return canManage ? (
        <Trans>
          For what only your backend sees, such as a signup or a payment. Track forwards the visitor’s address and
          browser, so the event joins their visit; requests with Do Not Track or Global Privacy Control are not sent. It
          needs an{" "}
          <Link to="/settings/api-keys" className="font-medium underline underline-offset-4">
            API key
          </Link>{" "}
          with the analytics:write scope, which stays on your server.
        </Trans>
      ) : (
        <Trans>
          For what only your backend sees, such as a signup or a payment. Track forwards the visitor’s address and
          browser, so the event joins their visit; requests with Do Not Track or Global Privacy Control are not sent. It
          needs an API key with the analytics:write scope from an owner or admin, which stays on your server.
        </Trans>
      )
    case "curl":
      return (
        <Trans>
          Up to 100 events per request, each with the visitor’s IP address and user agent or your own visitor_key.
          Neither is stored. Events left out as invalid come back in errors with their position; see what arrived under
          Test events.
        </Trans>
      )
    case "events":
      return (
        <Trans>
          data-outbound counts clicks on links to other sites, data-files downloads of documents and archives, and
          data-chat each time a visitor opens the chat. track() sends your own events with up to 30 props; e-mail
          addresses in props are dropped. Make goals from events in the Goals view.
        </Trans>
      )
    case "optout":
      return (
        <Trans>
          Put these links on your privacy page. Opting out is the only thing the script stores on the visitor’s device,
          and only when they ask for it. Visitors with Do Not Track or Global Privacy Control are never counted.
        </Trans>
      )
    case "consent":
      return (
        <Trans>
          With data-consent="required" the script sends nothing until your consent tool says the visitor agreed. Set
          Collection to “Only with consent” in the general settings too, so the server refuses events without it.
        </Trans>
      )
    case "domain":
      return (
        <Trans>
          Content blockers often stop scripts from other domains. Serving the script and its endpoint from your own site
          keeps those visitors counted. The Yuva server has to trust your proxy’s forwarded address; otherwise all
          visitors look like one.
        </Trans>
      )
  }
}
