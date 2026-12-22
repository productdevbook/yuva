import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { useId, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Card, CardBody, CardFoot, CardHeading, CardRow } from "@/components/SettingsCard"
import { SortRow, SortRows } from "@/components/SortRows"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Loaded } from "@/features/settings/Loaded"
import {
  useDeleteProactive,
  useOrderProactive,
  useProactiveMessages,
  useSwitchProactive,
} from "@/features/settings/products/channelQueries"
import { ProactiveDialog, ProactiveView } from "@/features/settings/products/ProactiveDialog"
import { MAX_PROACTIVE } from "@/features/settings/products/proactiveForm"
import { RowMenu, useMoveActions } from "@/features/settings/RowMenu"
import type { Channel, ProactiveMessage } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

function RowText({ message: m, onOpen }: { message: ProactiveMessage; onOpen: () => void }) {
  const { i18n } = useLingui()
  const minutes = m.delay_seconds >= 60 && m.delay_seconds % 60 === 0
  const delay = new Intl.NumberFormat(i18n.locale, {
    style: "unit",
    unit: minutes ? "minute" : "second",
    unitDisplay: "long",
  }).format(minutes ? m.delay_seconds / 60 : m.delay_seconds)
  const started = new Intl.NumberFormat(i18n.locale).format(m.conversations)
  return (
    <button
      type="button"
      className="flex min-h-12 min-w-0 flex-1 flex-col justify-center py-2 text-start"
      onClick={onOpen}
    >
      <span className={cn("max-w-full truncate font-medium", !m.enabled && "text-muted-foreground")} dir="auto">
        {m.name}
      </span>
      <span className="max-w-full truncate text-[13px] text-muted-foreground" dir="ltr">
        {m.url_patterns.join(", ")}
      </span>
      <span className="text-[13px] text-muted-foreground">
        <Trans>Delay: {delay}</Trans>
        {" · "}
        <Trans>Conversations started: {started}</Trans>
      </span>
    </button>
  )
}

export function ProactiveMessages({ channel }: { channel: Channel }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const reason = useId()
  const messages = useProactiveMessages(channel.id)
  const order = useOrderProactive(channel.id)
  const toggle = useSwitchProactive(channel.id)
  const remove = useDeleteProactive(channel.id)
  const moves = useMoveActions()
  const [confirm, dialog] = useConfirm()
  const [open, setOpen] = useState<ProactiveMessage | "new" | null>(null)
  const failed = order.error ?? toggle.error ?? remove.error
  const change = <V,>(run: (value: V) => void) => {
    return (value: V) => {
      for (const m of [order, toggle, remove]) if (m.isError) m.reset()
      run(value)
    }
  }
  const reorder = change(order.mutate)
  const flip = change(toggle.mutate)
  const drop = change(remove.mutate)
  const close = () => setOpen(null)
  return (
    <Card id="proactive" bare>
      <CardBody>
        <CardHeading
          title={<Trans>Proactive messages</Trans>}
          text={<Trans>Offer help on the pages you choose. The message shows next to the chat button.</Trans>}
        />
      </CardBody>
      <Loaded query={messages}>
        {(rows) => {
          const ids = rows.map((m) => m.id)
          const full = rows.length >= MAX_PROACTIVE
          return (
            <>
              {rows.length === 0 && (
                <CardRow className="justify-center text-[13px] text-muted-foreground">
                  <Trans>No proactive messages yet</Trans>
                </CardRow>
              )}
              <SortRows ids={ids} onOrder={reorder}>
                {rows.map((m) => {
                  const { name } = m
                  return (
                    <SortRow key={m.id} id={m.id} ids={ids} name={name} onOrder={reorder} disabled={!canManage}>
                      {(handle) => (
                        <CardRow className={cn("gap-2 py-0", canManage && "pe-2")}>
                          {canManage && handle}
                          <RowText message={m} onOpen={() => setOpen(m)} />
                          {canManage ? (
                            <Switch
                              aria-label={t`On: ${name}`}
                              checked={m.enabled}
                              onCheckedChange={(enabled) => flip({ id: m.id, enabled })}
                            />
                          ) : (
                            <span className="text-[13px] text-muted-foreground">{m.enabled ? t`On` : t`Off`}</span>
                          )}
                          {canManage && (
                            <RowMenu
                              name={name}
                              actions={[
                                { label: t`Edit`, run: () => setOpen(m) },
                                ...moves(ids, m.id, reorder, false),
                                {
                                  label: t`Delete`,
                                  destructive: true,
                                  run: () =>
                                    confirm({
                                      title: t`Delete ${name}?`,
                                      description: t`Visitors no longer see it. Conversations that started on it keep their messages.`,
                                      confirm: t`Delete`,
                                      run: () => drop(m.id),
                                    }),
                                },
                              ]}
                            />
                          )}
                        </CardRow>
                      )}
                    </SortRow>
                  )
                })}
              </SortRows>
              {failed ? (
                <CardBody>
                  <ErrorAlert error={failed} />
                </CardBody>
              ) : null}
              {canManage && (
                <CardFoot
                  note={
                    <span id={reason}>
                      {full ? (
                        <Trans>At most 20 proactive messages. Delete one to add another.</Trans>
                      ) : (
                        rows.length > 1 && (
                          <Trans>
                            Drag a row by its handle, or use its menu. When several fit a page, the first one whose time
                            has passed shows.
                          </Trans>
                        )
                      )}
                    </span>
                  }
                >
                  <Button
                    variant="outline"
                    size="sm"
                    className="max-sm:h-10"
                    disabled={full}
                    aria-describedby={full ? reason : undefined}
                    onClick={() => setOpen("new")}
                  >
                    <PlusIcon data-icon="inline-start" />
                    <Trans>Add a proactive message</Trans>
                  </Button>
                </CardFoot>
              )}
            </>
          )
        }}
      </Loaded>
      {open &&
        (canManage ? (
          <ProactiveDialog channelId={channel.id} message={open === "new" ? undefined : open} onClose={close} />
        ) : (
          open !== "new" && <ProactiveView message={open} onClose={close} />
        ))}
      {dialog}
    </Card>
  )
}
