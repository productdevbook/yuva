import { Trans, useLingui } from "@lingui/react/macro"
import { CircleCheckIcon, TriangleAlertIcon, WrenchIcon } from "lucide-react"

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
    <section className="y-cd" aria-label={i.title}>
      <div className="y-ch">
        <h2 dir="auto">{i.title}</h2>
        <IncidentState incident={i} />
        <span className="y-ac">
          <LinkButton size="sm" to={at(`/status-pages/${page.id}/incidents/${i.id}`)}>
            <Trans>Post an update</Trans>
          </LinkButton>
        </span>
      </div>
      <p className="y-s13 y-q px-4 py-2">{[since, ...names].join(" · ")}</p>
      <ol>
        {i.updates
          .toSorted((a, b) => b.created_at.localeCompare(a.created_at))
          .map((u) => {
            const member = u.author_member_id ? members.get(u.author_member_id) : undefined
            const author = member ? memberName(member) : u.author_api_key_id ? t`API key` : t`Automatic`
            return (
              <li key={u.id} className="y-upd">
                <p className="y-s13">
                  <b className="y-b6">{text.incident[u.state]}</b>{" "}
                  <span className="y-q">
                    ·{" "}
                    <time dateTime={u.created_at} title={formatDateTime(u.created_at, i18n.locale)}>
                      {formatShort(u.created_at, i18n.locale)}
                    </time>{" "}
                    · {author}
                  </span>
                </p>
                {u.body && (
                  <p className="y-mt4 break-words whitespace-pre-line" dir="auto">
                    {u.body}
                  </p>
                )}
              </li>
            )
          })}
      </ol>
    </section>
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
    <div className={cn("y-note", state === "operational" ? "y-ok" : state === "maintenance" && "y-in")}>
      {state === "operational" ? (
        <CircleCheckIcon aria-hidden className="y-i" size={16} />
      ) : state === "maintenance" ? (
        <WrenchIcon aria-hidden className="y-i" size={16} />
      ) : (
        <TriangleAlertIcon aria-hidden className="y-i" size={16} />
      )}
      {state === "operational" ? (
        <p className="y-s13">
          <Trans>
            <b>Everything works.</b> No incident is running.
          </Trans>
        </p>
      ) : (
        <p className="y-s13">
          <b>{text.component[state]}</b>
        </p>
      )}
    </div>
  )
}
