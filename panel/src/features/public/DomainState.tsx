import { Trans, useLingui } from "@lingui/react/macro"
import { CircleCheckIcon, ClockIcon, TriangleAlertIcon } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import type { StatusCustomDomain } from "@/lib/api"
import { formatRelative } from "@/lib/format"

export function DomainState({ d }: { d: StatusCustomDomain }) {
  const { i18n } = useLingui()
  const missing = d.missing_since ? formatRelative(d.missing_since, i18n.locale) : ""
  const cf = d.cloudflare
  const live =
    d.state === "verified" && (d.certificates === "ask" || (cf?.status === "active" && cf.ssl_status === "active"))
  const seen = d.problem && d.problem !== "taken" && d.problem !== "expired" ? d.problem : ""
  return (
    <Alert>
      {live ? (
        <CircleCheckIcon className="text-good" />
      ) : d.state === "pending" || d.state === "verified" ? (
        <ClockIcon />
      ) : (
        <TriangleAlertIcon className="text-warn" />
      )}
      <AlertDescription className="flex flex-col gap-1">
        {d.state === "pending" ? (
          <Trans>
            Waiting for the two DNS records below. Add them where you manage the domain; DNS changes can take a while to
            spread. Yuva looks every 10 minutes, and the claim ends if they are not found within 7 days.
          </Trans>
        ) : d.state === "verified" ? (
          live ? (
            <span>
              <Trans>The page answers at</Trans>{" "}
              <a href={`https://${d.domain}`} target="_blank" rel="noreferrer" className="underline" dir="ltr">
                {d.domain}
              </a>
            </span>
          ) : (
            <Trans>
              Links and feeds keep using the address on this server until the hostname and its certificate are both
              active.
            </Trans>
          )
        ) : d.state === "off" ? (
          <Trans>
            The records were gone for 3 days, so the domain no longer shows this page and is not checked any more. Put
            the records back and start over.
          </Trans>
        ) : d.problem === "taken" ? (
          <Trans>
            Another page verified this domain first, and only a verified claim holds a name. Remove the domain, or start
            over once the other page lets it go.
          </Trans>
        ) : d.problem === "expired" ? (
          <Trans>
            The records were not found within 7 days, so the claim ended. Add the records below, then start over for 7
            more days.
          </Trans>
        ) : (
          <Trans>
            The records exist, but they do not point where Yuva needs them. Change them to match the ones below. Yuva
            looks again every 10 minutes.
          </Trans>
        )}
        {missing && (
          <Trans>
            The records have not been visible since {missing}. The domain is turned off after 3 days unless they come
            back.
          </Trans>
        )}
        {seen && <Trans>The last check saw: {seen}</Trans>}
      </AlertDescription>
    </Alert>
  )
}
