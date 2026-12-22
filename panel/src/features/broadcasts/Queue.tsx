import { Trans, useLingui } from "@lingui/react/macro"
import { CircleAlertIcon, CircleCheckIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { LinkButton } from "@/components/LinkButton"
import { ProductMark } from "@/components/ProductMark"
import { Button } from "@/components/ui/button"
import { ActionProblem } from "@/features/broadcasts/ActionProblem"
import { Box } from "@/features/broadcasts/Box"
import { isActive, useBroadcastAction } from "@/features/broadcasts/broadcastQueries"
import { BroadcastProgress, BroadcastState } from "@/features/broadcasts/BroadcastState"
import { SENDERS } from "@/features/broadcasts/CampaignNav"
import { broadcastLink } from "@/features/broadcasts/link"
import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { useNumber } from "@/features/broadcasts/numbers"
import { addressOf, senderState, useSenderText } from "@/features/broadcasts/sender"
import { progressOf, whenOf } from "@/features/broadcasts/state"
import { useScoped } from "@/features/broadcasts/useScoped"
import type { Broadcast } from "@/lib/api"
import { formatRelative, formatShort } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"

function Waits({ b }: { b: Broadcast }) {
  const num = useNumber()
  const senderText = useSenderText()
  const channel = useInboxChannels(b.inbox_id).data?.find((c) => c.id === b.channel_id)
  if (isActive(b)) {
    const { done, total } = progressOf(b)
    const sent = num(done)
    const all = num(total)
    return (
      <span className="flex flex-col gap-1.5">
        {b.state !== "preparing" && (
          <span className="tabular-nums">
            <Trans>
              {sent} of {all} done
            </Trans>
          </span>
        )}
        <span className="block max-w-sm">
          <BroadcastProgress b={b} />
        </span>
      </span>
    )
  }
  if (!channel) return null
  const state = senderState(channel)
  if (state !== "ready") {
    const problem = senderText[state]
    const name = channel.name
    return (
      <span className="flex items-start gap-1.5 text-late">
        <CircleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
        <Trans>
          Sender not ready: {name}, {problem}. Sending cannot start until it is fixed.
        </Trans>
      </span>
    )
  }
  const from = addressOf(channel)
  return (
    <span className="flex items-center gap-1.5">
      <CircleCheckIcon className="size-3.5 shrink-0 text-good" />
      <span>
        <Trans>Ready</Trans>
        {from && (
          <>
            {" · "}
            <Trans>
              from <span dir="ltr">{from}</span>
            </Trans>
          </>
        )}
      </span>
    </span>
  )
}

function Action({ b }: { b: Broadcast }) {
  const { canManage } = useSession()
  const action = useBroadcastAction(b.id)
  const channel = useInboxChannels(b.inbox_id).data?.find((c) => c.id === b.channel_id)
  const at = useScoped()
  if (!canManage) return null
  if (b.state === "sending" || b.state === "paused") {
    const paused = b.state === "paused"
    return (
      <span className="flex flex-col items-end gap-1">
        <Button
          variant={paused ? "default" : "outline"}
          disabled={action.isPending}
          onClick={() => action.mutate(paused ? "resume" : "pause")}
        >
          {paused ? <Trans>Resume</Trans> : <Trans>Pause</Trans>}
        </Button>
        <ActionProblem b={b} error={action.error} />
      </span>
    )
  }
  if (b.state === "scheduled" && channel && senderState(channel) !== "ready")
    return (
      <LinkButton variant="outline" to={at(SENDERS)}>
        <Trans>Fix</Trans>
      </LinkButton>
    )
  return null
}

export function Queue({ items }: { items: Broadcast[] }) {
  const { t, i18n } = useLingui()
  const at = useScoped()
  const products = useProducts()
  const many = (products?.length ?? 0) > 1
  const queue = items
    .filter((b) => b.state === "scheduled" || isActive(b))
    .toSorted((a, b) => Number(!isActive(a)) - Number(!isActive(b)) || (whenOf(a) ?? "").localeCompare(whenOf(b) ?? ""))
  if (queue.length === 0) return null
  const n = queue.length
  return (
    <Box
      title={
        <>
          {t`Queue`}{" "}
          <span className="ms-1 rounded-full bg-foreground/5 px-1.5 text-xs leading-5 font-medium tabular-nums">
            {n}
          </span>
        </>
      }
      note={<Trans>Sending and scheduled broadcasts, with what each waits for</Trans>}
    >
      <ul className="divide-y">
        {queue.map((b) => {
          const product = many ? productOf(products, b.inbox_id) : undefined
          const when = whenOf(b)
          const late = b.state === "scheduled"
          return (
            <li key={b.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-4 py-3 text-sm">
              {product && <ProductMark inbox={product.inbox} size="sm" className="mt-0.5" />}
              <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2">
                  <Link
                    to={at(broadcastLink(b.id))}
                    className="min-w-0 truncate font-medium underline-offset-4 hover:underline"
                    dir="auto"
                  >
                    {b.name}
                  </Link>
                  <BroadcastState b={b} />
                </span>
                <span className="text-xs text-muted-foreground">
                  <Waits b={b} />
                </span>
              </div>
              {when && (
                <span className="flex flex-col items-end text-xs text-muted-foreground tabular-nums">
                  <span className="text-sm text-foreground">{formatShort(when, i18n.locale)}</span>
                  {late && formatRelative(when, i18n.locale)}
                </span>
              )}
              <Action b={b} />
            </li>
          )
        })}
      </ul>
    </Box>
  )
}
