import { Trans, useLingui } from "@lingui/react/macro"
import { CircleCheckIcon, TriangleAlertIcon, WrenchIcon } from "lucide-react"

import { Box } from "@/components/Box"
import { LinkButton } from "@/components/LinkButton"
import { useGo } from "@/features/public/useGo"
import { IncidentState, startOf } from "@/features/status/IncidentState"
import { useOpenIncidents, useStatusComponents } from "@/features/status/queries"
import { isClosed, useStatusText } from "@/features/status/text"
import type { StatusIncident, StatusPage } from "@/lib/api"
import { formatDateTime, formatShort } from "@/lib/format"
import { cn } from "@/lib/utils"
import { memberName, useMemberMap } from "@/lib/workspace"

function Running({ page, incident: i }: { page: StatusPage; incident: StatusIncident }) {
  const { t, i18n } = useLingui()
  const { at } = useGo()
  const text = useStatusText()
  const members = useMemberMap()
  const parts = useStatusComponents(page.id).data ?? []
  const names = i.components.map((c) => parts.find((p) => p.id === c.component_id)?.name).filter(Boolean)
  const since = formatShort(startOf(i), i18n.locale)
  return (
    <Box
      label={i.title}
      title={i.title}
      head={<IncidentState incident={i} />}
      text={[since, ...names].join(" · ")}
      actions={
        <LinkButton size="sm" to={at(`/status-pages/${page.id}/incidents/${i.id}`)}>
          <Trans>Post an update</Trans>
        </LinkButton>
      }
    >
      <ol>
        {i.updates
          .toSorted((a, b) => b.created_at.localeCompare(a.created_at))
          .map((u) => {
            const member = u.author_member_id ? members.get(u.author_member_id) : undefined
            const author = member ? memberName(member) : u.author_api_key_id ? t`API key` : t`Automatic`
            return (
              <li key={u.id} className="border-t px-4 py-3 first:border-t-0">
                <p className="text-[13px] leading-[18px]">
                  <span className="font-semibold">{text.incident[u.state]}</span>{" "}
                  <span className="text-ink-quiet">
                    ·{" "}
                    <time dateTime={u.created_at} title={formatDateTime(u.created_at, i18n.locale)}>
                      {formatShort(u.created_at, i18n.locale)}
                    </time>{" "}
                    · {author}
                  </span>
                </p>
                {u.body && (
                  <p className="mt-1 break-words whitespace-pre-line" dir="auto">
                    {u.body}
                  </p>
                )}
              </li>
            )
          })}
      </ol>
    </Box>
  )
}

export function Now({ page }: { page: StatusPage }) {
  const text = useStatusText()
  const open = (useOpenIncidents(page.id).data?.items ?? []).filter((i) => !isClosed(i) && i.published_at)
  const { state } = page
  if (open.length > 0)
    return (
      <>
        {open.map((i) => (
          <Running key={i.id} page={page} incident={i} />
        ))}
      </>
    )
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-xl px-4 py-3 text-[13px] leading-[18px] [&_svg]:mt-px [&_svg]:size-4 [&_svg]:shrink-0",
        state === "operational" ? "bg-good-tint text-good-ink" : "bg-warn-tint text-warn"
      )}
    >
      {state === "operational" ? <CircleCheckIcon /> : state === "maintenance" ? <WrenchIcon /> : <TriangleAlertIcon />}
      {state === "operational" ? (
        <p>
          <Trans>
            <b className="font-semibold">Everything works.</b> No incident is running.
          </Trans>
        </p>
      ) : (
        <p className="font-semibold">{text.component[state]}</p>
      )}
    </div>
  )
}
