import { Trans } from "@lingui/react/macro"
import { Link } from "react-router"

import { ErrorLine } from "@/components/common"
import { ExportButtons } from "@/components/common/ExportButtons"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { Tiles } from "@/features/broadcasts/ListPage"
import { useList } from "@/features/broadcasts/queries"
import { Subscribers } from "@/features/broadcasts/Subscribers"
import { Card, Section } from "@/components/common/FormParts"
import { statusLink } from "@/features/status/queries"
import { api, type StatusPage } from "@/lib/api"
import { saveDownload } from "@/lib/download"
import { useSession } from "@/lib/session"
import { EmptyView } from "@/components/common/EmptyView"
import { Button } from "@/components/ui/button"

export function SubscribersTab({ page }: { page: StatusPage }) {
  const { canManage } = useSession()
  const listId = page.email_subscribers.list_id ?? ""
  const list = useList(listId)
  if (!listId) {
    return (
      <EmptyView
        title={<Trans>No e-mail subscribers yet</Trans>}
        text={<Trans>Turn on e-mail subscribers in the page settings to let visitors subscribe to notices.</Trans>}
        action={
          canManage && (
            <Button variant="line" size="bar" render={<Link to={statusLink(page.id, "settings")} />}>
              <Trans>Open the page settings</Trans>
            </Button>
          )
        }
      />
    )
  }
  if (list.isPending)
    return (
      <div aria-busy>
        <ListSkeleton rows={4} />
      </div>
    )
  const l = list.data
  if (!l) return <ErrorLine error={list.error} />
  return (
    <div className="flex flex-col gap-8" data-testid="status-subscribers">
      {!page.email_subscribers.enabled && (
        <p className="text-body text-muted-foreground">
          <Trans>E-mail subscribers are off. Nobody can subscribe and no notices go out, but the list is kept.</Trans>
        </p>
      )}
      <Tiles list={l} />
      <Subscribers list={l} />
      {canManage && (
        <Section
          title={<Trans>Consent export</Trans>}
          description={
            <Trans>
              One row per event, oldest first: who agreed or left, when, how, from which page and IP address, and the
              words they saw. Keep it as proof of consent or to answer a person who asks what you hold.
            </Trans>
          }
        >
          <Card>
            <ExportButtons
              testId="status-subscribers-export"
              run={(format) =>
                saveDownload(
                  api.GET("/v1/lists/{listId}/consent-export", {
                    params: { path: { listId: l.id }, query: { format } },
                    parseAs: "blob",
                  }),
                  `consent-${l.name}.${format}`
                )
              }
            />
          </Card>
        </Section>
      )}
    </div>
  )
}
