import { Trans, useLingui } from "@lingui/react/macro"
import { CircleCheckIcon, TriangleAlertIcon, WrenchIcon } from "lucide-react"
import { Link } from "react-router"

import { LinkButton } from "@/components/LinkButton"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item"
import { useGo } from "@/features/public/useGo"
import { IncidentState, startOf } from "@/features/status/IncidentState"
import { useOpenIncidents } from "@/features/status/queries"
import { isClosed, useStatusText } from "@/features/status/text"
import type { StatusPage } from "@/lib/api"
import { formatShort } from "@/lib/format"

export function Now({ page }: { page: StatusPage }) {
  const { t, i18n } = useLingui()
  const { at } = useGo()
  const text = useStatusText()
  const open = (useOpenIncidents(page.id).data?.items ?? []).filter((i) => !isClosed(i))
  const { state } = page
  return (
    <section className="flex flex-col gap-4">
      <h2 className="flex items-center gap-2 text-xl font-semibold">
        {state === "operational" ? (
          <CircleCheckIcon className="size-5 text-good" />
        ) : state === "maintenance" ? (
          <WrenchIcon className="size-5" />
        ) : (
          <TriangleAlertIcon className={state === "degraded" ? "size-5 text-warn" : "size-5 text-late"} />
        )}
        {state === "operational" ? t`Everything works` : text.component[state]}
      </h2>
      {open.length > 0 && (
        <ItemGroup className="gap-2!">
          {open.map((i) => {
            const to = at(`/status/incidents/${page.id}/${i.id}`)
            const last = i.updates.toSorted((a, b) => b.created_at.localeCompare(a.created_at))[0]
            return (
              <Item key={i.id} variant="outline" role="listitem" className="relative">
                <ItemContent className="min-w-0">
                  <ItemTitle>
                    <Link to={to} dir="auto" className="after:absolute after:inset-0">
                      {i.title}
                    </Link>
                    <IncidentState incident={i} />
                  </ItemTitle>
                  <ItemDescription>
                    {[formatShort(startOf(i), i18n.locale), last?.body].filter(Boolean).join(" · ")}
                  </ItemDescription>
                </ItemContent>
                <ItemActions className="relative z-1">
                  <LinkButton variant="outline" size="sm" to={to}>
                    {i.published_at ? <Trans>Post an update</Trans> : <Trans>Review</Trans>}
                  </LinkButton>
                </ItemActions>
              </Item>
            )
          })}
        </ItemGroup>
      )}
    </section>
  )
}
