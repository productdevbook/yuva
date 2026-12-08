import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ChevronRightIcon, PlusIcon } from "lucide-react"
import { Link } from "react-router"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { CardBody, CardFoot, CardHeading, CardRow, CardStack, SettingsCard } from "@/components/SettingsCard"
import { Badge } from "@/components/ui/badge"
import { usePolicyText } from "@/features/settings/inbox/policyForm"
import { Loaded } from "@/features/settings/Loaded"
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
      badges={policies.data && <Badge variant="secondary">{new Intl.NumberFormat(i18n.locale).format(count)}</Badge>}
      meta={<Trans>How fast the team replies to and resolves the conversations each policy matches.</Trans>}
      actions={add}
    >
      <Loaded query={policies}>
        {(data) => {
          const rows = data.toSorted((a, b) => a.position - b.position)
          return (
            <CardStack>
              <SettingsCard>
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
                {rows.map((p, n) => (
                  <CardRow key={p.id} className="gap-2 py-0 pe-2">
                    <span className="w-5 shrink-0 text-end text-[13px] text-muted-foreground tabular-nums">
                      {n + 1}
                    </span>
                    <Link
                      to={`/settings/sla/${p.id}`}
                      className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-2 hover:underline-offset-2"
                    >
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className={cn("truncate font-medium", !p.enabled && "text-muted-foreground")} dir="auto">
                          {p.name}
                        </span>
                        <span className="truncate text-[13px] text-muted-foreground">{text(p)}</span>
                      </span>
                      {!p.enabled && (
                        <Badge variant="outline">
                          <Trans>Off</Trans>
                        </Badge>
                      )}
                      <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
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
                ))}
                {order.error ? (
                  <CardBody>
                    <ErrorAlert error={order.error} />
                  </CardBody>
                ) : null}
                <CardFoot
                  note={
                    <Trans>Change the order from each row's menu; a policy that is off is skipped. At most 100.</Trans>
                  }
                />
              </SettingsCard>
            </CardStack>
          )
        }}
      </Loaded>
    </SettingsPage>
  )
}
