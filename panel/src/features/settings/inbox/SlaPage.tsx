import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ChevronRightIcon, PlusIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { Card, CardBody, CardFoot, CardHeading, CardRow, CardStack } from "@/components/SettingsCard"
import { Badge } from "@/components/ui/badge"
import { usePolicyText } from "@/features/settings/inbox/policyForm"
import { Loaded } from "@/features/settings/Loaded"
import { SortRow, SortRows } from "@/components/SortRows"
import { RowMenu, useMoveActions } from "@/features/settings/RowMenu"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { useSlaPolicies } from "@/lib/workspace"

const LIMIT = 100

export function SlaPage() {
  const { i18n } = useLingui()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const policies = useSlaPolicies()
  const text = usePolicyText()
  const moves = useMoveActions()
  const order = useMutation({
    mutationFn: (ids: string[]) => unwrap(api.PUT("/v1/sla-policies/order", { body: { ids } })),
    onSettled: () => qc.invalidateQueries({ queryKey: keys.slaPolicies(ws) }),
  })
  const count = policies.data?.length ?? 0
  const add = count < LIMIT && (
    <LinkButton to="/settings/sla/new">
      <PlusIcon data-icon="inline-start" />
      <Trans>New policy</Trans>
    </LinkButton>
  )
  return (
    <SettingsPage
      part="sla"
      meta={policies.data && <Badge variant="secondary">{new Intl.NumberFormat(i18n.locale).format(count)}</Badge>}
      intro={<Trans>How fast the team replies to and resolves the conversations each policy matches.</Trans>}
      actions={add}
    >
      <Loaded query={policies}>
        {(data) => {
          const rows = data.toSorted((a, b) => a.position - b.position)
          const ids = rows.map((x) => x.id)
          return (
            <CardStack>
              <Card bare>
                <CardBody>
                  <CardHeading
                    title={<Trans>Match order</Trans>}
                    text={
                      <Trans>
                        The first policy that is on and matches a conversation applies, so keep the most specific ones
                        on top. Targets count in each inbox's business hours.
                      </Trans>
                    }
                  />
                </CardBody>
                {rows.length === 0 && (
                  <CardRow className="justify-center text-[13px] text-muted-foreground">
                    <Trans>No policies yet. Conversations have no reply-time targets.</Trans>
                  </CardRow>
                )}
                <SortRows ids={ids} onOrder={order.mutate}>
                  {rows.map((p, n) => (
                    <SortRow
                      key={p.id}
                      id={p.id}
                      ids={ids}
                      name={p.name}
                      onOrder={order.mutate}
                      disabled={order.isPending}
                    >
                      {(handle) => (
                        <CardRow className="gap-2 py-0 pe-2">
                          {handle}
                          <span className="w-5 shrink-0 text-end text-[13px] text-muted-foreground tabular-nums">
                            {n + 1}
                          </span>
                          <Link
                            to={`/settings/sla/${p.id}`}
                            className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 hover:underline-offset-2"
                          >
                            <span className="flex min-w-0 flex-1 flex-col">
                              <span
                                className={cn("truncate font-medium", !p.enabled && "text-muted-foreground")}
                                dir="auto"
                              >
                                {p.name}
                              </span>
                              <span className="truncate text-[13px] text-muted-foreground">{text(p)}</span>
                            </span>
                            {!p.enabled && (
                              <Badge variant="outline">
                                <Trans>Off</Trans>
                              </Badge>
                            )}
                            <ChevronRightIcon
                              aria-hidden
                              className="size-4 shrink-0 text-muted-foreground rtl:rotate-180"
                            />
                          </Link>
                          <RowMenu
                            name={p.name}
                            actions={moves(
                              rows.map((x) => x.id),
                              p.id,
                              order.mutate,
                              order.isPending
                            )}
                          />
                        </CardRow>
                      )}
                    </SortRow>
                  ))}
                </SortRows>
                {order.error ? (
                  <CardBody>
                    <ErrorAlert error={order.error} />
                  </CardBody>
                ) : null}
                <CardFoot
                  note={
                    <Trans>
                      Drag a row by its handle, or use its menu; a policy that is off is skipped. At most 100.
                    </Trans>
                  }
                />
              </Card>
            </CardStack>
          )
        }}
      </Loaded>
    </SettingsPage>
  )
}
