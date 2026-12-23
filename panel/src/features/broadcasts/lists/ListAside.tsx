import { Trans, useLingui } from "@lingui/react/macro"
import { CircleCheckIcon, DownloadIcon, PlusIcon, TriangleAlertIcon, ZapIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { Facts } from "@/components/Facts"
import { ProductMark } from "@/components/ProductMark"
import { Side } from "@/components/Side"
import { Button } from "@/components/ui/button"
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { useBroadcasts } from "@/features/broadcasts/broadcastQueries"
import { BroadcastState } from "@/features/broadcasts/BroadcastState"
import { whenOf } from "@/features/broadcasts/state"
import { usePatchList } from "@/features/broadcasts/lists/queries"
import { broadcastLink } from "@/features/broadcasts/link"
import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { addressOf } from "@/features/broadcasts/sender"
import { useScoped } from "@/features/broadcasts/useScoped"
import type { MailingList } from "@/lib/api"
import { formatDate, formatShort } from "@/lib/format"
import { useErrorText } from "@/lib/errors"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

function Toggle({
  id,
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  id: string
  label: React.ReactNode
  hint: React.ReactNode
  checked: boolean
  disabled: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <Field orientation="horizontal">
      <FieldContent>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <FieldDescription>{hint}</FieldDescription>
      </FieldContent>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </Field>
  )
}

export function ListAside({
  list,
  onSettings,
  onExport,
  onNew,
}: {
  list: MailingList
  onSettings: () => void
  onExport: () => void
  onNew: (triggered: boolean) => void
}) {
  const { t, i18n } = useLingui()
  const at = useScoped()
  const { canManage } = useSession()
  const products = useProducts()
  const product = productOf(products, list.inbox_id)
  const channels = useInboxChannels(list.inbox_id).data
  const channel = channels?.find((c) => c.id === list.channel_id) ?? channels?.find((c) => c.kind === "email")
  const all = useBroadcasts(list.inbox_id).data?.pages.flatMap((p) => p.items) ?? []
  const sentTo = all.filter((b) => b.kind === "once" && b.audience.list_ids.includes(list.id)).slice(0, 5)
  const patch = usePatchList(list)
  const errorText = useErrorText()
  const change = (body: { double_opt_in?: boolean; public?: boolean }) =>
    patch.mutate(body, { onError: (e) => toast(errorText(e)) })
  const locked = !canManage || !!list.archived_at || patch.isPending
  const starts = all.filter(
    (b) => b.kind === "triggered" && b.trigger?.event === "subscribed" && b.trigger.list_id === list.id
  )
  const yes = t`Yes`
  const no = t`No`
  return (
    <>
      <Side title={<Trans>Settings</Trans>}>
        <Toggle
          id="list-double-opt-in"
          label={<Trans>E-mail confirmation</Trans>}
          hint={<Trans>A new subscriber joins after clicking the confirmation link</Trans>}
          checked={list.double_opt_in}
          disabled={locked}
          onChange={(on) => change({ double_opt_in: on })}
        />
        <Toggle
          id="list-public"
          label={<Trans>Show on the preferences page</Trans>}
          hint={<Trans>Subscribers can join and leave this list themselves</Trans>}
          checked={list.public}
          disabled={locked}
          onChange={(on) => change({ public: on })}
        />
      </Side>
      <Side title={<Trans>Sent to this list</Trans>}>
        {sentTo.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {sentTo.map((b) => {
              const at2 = whenOf(b)
              return (
                <li key={b.id} className="flex items-center gap-2">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <Link to={at(broadcastLink(b.id))} className="truncate font-medium hover:underline" dir="auto">
                      {b.name}
                    </Link>
                    {at2 && <span className="text-[13px] text-ink-quiet">{formatShort(at2, i18n.locale)}</span>}
                  </span>
                  <BroadcastState b={b} />
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="text-[13px] text-ink-quiet">
            <Trans>No broadcast has gone to this list yet.</Trans>
          </p>
        )}
        {canManage && !list.archived_at && (
          <Button variant="outline" size="sm" className="w-fit" onClick={() => onNew(false)}>
            <PlusIcon data-icon="inline-start" />
            <Trans>Broadcast to this list</Trans>
          </Button>
        )}
      </Side>
      <Side
        title={
          <span className="flex items-center justify-between">
            <Trans>Sender</Trans>
            {canManage && (
              <button type="button" className="font-normal hover:underline" onClick={onSettings}>
                <Trans>Change</Trans>
              </button>
            )}
          </span>
        }
      >
        {channel ? (
          <p className="flex flex-col gap-1">
            <span className="flex items-center gap-2 font-medium">
              {product && <ProductMark inbox={product.inbox} size="sm" />}
              {channel.name}
            </span>
            <span className="font-mono text-xs text-muted-foreground" dir="ltr">
              {addressOf(channel)}
            </span>
            {list.sender_ready ? (
              <span className="flex items-center gap-1.5 text-xs text-good">
                <CircleCheckIcon className="size-3.5" />
                <Trans>Ready to send</Trans>
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-xs text-warn">
                <TriangleAlertIcon className="size-3.5" />
                <Trans>Cannot send yet</Trans>
              </span>
            )}
          </p>
        ) : (
          <p className="text-muted-foreground">
            <Trans>No e-mail channel yet.</Trans>
          </p>
        )}
      </Side>
      <Side title={<Trans>List</Trans>}>
        <Facts
          rows={[
            [t`Marketing`, list.commercial ? yes : no],
            [t`Welcome mail`, list.welcome ? yes : no],
            [t`Created`, formatDate(list.created_at, i18n.locale)],
          ]}
        />
      </Side>
      <Side title={<Trans>Starts on joining</Trans>}>
        {starts.length > 0 ? (
          <ul className="flex flex-col gap-1.5">
            {starts.map((b) => (
              <li key={b.id} className="flex items-center gap-2">
                <ZapIcon className="size-3.5 shrink-0 text-muted-foreground" />
                <Link to={at(broadcastLink(b.id))} className="min-w-0 flex-1 truncate hover:underline" dir="auto">
                  {b.name}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground">
            <Trans>No triggered e-mail starts when someone joins this list.</Trans>
          </p>
        )}
        {canManage && !list.archived_at && (
          <Button variant="outline" size="sm" className="w-fit" onClick={() => onNew(true)}>
            <PlusIcon data-icon="inline-start" />
            <Trans>Triggered e-mail</Trans>
          </Button>
        )}
      </Side>
      {canManage && (
        <Side title={<Trans>Consent records</Trans>}>
          <p className="text-muted-foreground">
            <Trans>
              One row per event: who agreed or left, when, how, from which page and what text they saw. Proof for GDPR
              and KVKK.
            </Trans>
          </p>
          <Button variant="outline" size="sm" className="w-fit" onClick={onExport}>
            <DownloadIcon data-icon="inline-start" />
            <Trans>Consent export</Trans>
          </Button>
        </Side>
      )}
    </>
  )
}
