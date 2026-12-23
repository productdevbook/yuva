import { Trans, useLingui } from "@lingui/react/macro"
import { LockIcon, TriangleAlertIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { Box, BoxRow, BoxRows } from "@/features/public/Box"
import { useGo } from "@/features/public/useGo"
import { certExpiring } from "@/features/status/certificate"
import { IncidentState, startOf } from "@/features/status/IncidentState"
import { useStatusMonitors } from "@/features/status/monitorQueries"
import { useOpenIncidents } from "@/features/status/queries"
import { isClosed } from "@/features/status/text"
import type { StatusPage } from "@/lib/api"
import { useMinute } from "@/lib/sla"
import { formatDate, formatShort } from "@/lib/format"

export function Waiting({ page, empty }: { page: StatusPage; empty?: React.ReactNode }) {
  const { t, i18n } = useLingui()
  const { at } = useGo()
  const now = useMinute()
  const open = (useOpenIncidents(page.id).data?.items ?? []).filter((i) => !isClosed(i) && !i.published_at)
  const certs = (useStatusMonitors(page.id).data ?? []).flatMap((m) => {
    const expires = certExpiring(m, now)
    return expires ? [{ m, expires }] : []
  })
  const total = open.length + certs.length
  if (total === 0) return empty ?? null
  return (
    <Box title={t`Waiting for you`} count={total}>
      <BoxRows label={t`Waiting for you`}>
        {open.map((i) => {
          const to = at(`/status-pages/${page.id}/incidents/${i.id}`)
          const last = i.updates.toSorted((a, b) => b.created_at.localeCompare(a.created_at))[0]
          return (
            <BoxRow
              key={i.id}
              icon={<TriangleAlertIcon />}
              tone={i.published_at ? "late" : "warn"}
              title={
                <span className="flex flex-wrap items-center gap-2">
                  {i.title}
                  <IncidentState incident={i} />
                </span>
              }
              text={[formatShort(startOf(i), i18n.locale), last?.body].filter(Boolean).join(" · ")}
              action={
                <LinkButton variant="outline" size="sm" to={to}>
                  {i.published_at ? <Trans>Post an update</Trans> : <Trans>Review</Trans>}
                </LinkButton>
              }
            />
          )
        })}
        {certs.map(({ m, expires }) => {
          const date = formatDate(expires, i18n.locale)
          const past = Date.parse(expires) < now
          return (
            <BoxRow
              key={m.id}
              icon={<LockIcon />}
              tone={past ? "late" : "warn"}
              title={
                past ? t`The certificate of ${m.name} has expired` : t`The certificate of ${m.name} expires ${date}`
              }
              text={<Trans>Renew it before then, or the checks fail and the page shows the component as down.</Trans>}
              action={
                <LinkButton variant="outline" size="sm" to={at(`/status-pages/${page.id}/monitors/${m.id}`)}>
                  <Trans>Open the monitor</Trans>
                </LinkButton>
              }
            />
          )
        })}
      </BoxRows>
    </Box>
  )
}
