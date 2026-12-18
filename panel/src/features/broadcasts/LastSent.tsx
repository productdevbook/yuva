import { plural } from "@lingui/core/macro"
import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowDownIcon, ArrowUpIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { Spark } from "@/components/Spark"
import { Box } from "@/features/broadcasts/Box"
import { FINISHED } from "@/features/broadcasts/broadcastQueries"
import { broadcastLink } from "@/features/broadcasts/link"
import { useNumber, usePercent } from "@/features/broadcasts/numbers"
import { useScoped } from "@/features/broadcasts/useScoped"
import type { Broadcast } from "@/lib/api"
import { formatShort } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { cn } from "@/lib/utils"

type Key = "sent" | "clicked" | "replied" | "unsubscribed" | "bounced" | "complained"

export function Points({ value, goodDown }: { value: number; goodDown?: boolean }) {
  const { i18n } = useLingui()
  if (!value) return null
  const good = goodDown ? value < 0 : value > 0
  const Icon = value > 0 ? ArrowUpIcon : ArrowDownIcon
  const points = new Intl.NumberFormat(i18n.locale, { maximumFractionDigits: 1 }).format(Math.abs(value) * 100)
  return (
    <span className={cn("inline-flex items-center gap-0.5 font-medium", good ? "text-good" : "text-late")}>
      <Icon aria-hidden className="size-3" />
      <Trans>{points} pt</Trans>
    </span>
  )
}

function rate(b: Broadcast, key: Key) {
  return b.counts.sent > 0 ? b.counts[key] / b.counts.sent : 0
}

export function sentOnes(items: Broadcast[]) {
  return items
    .filter((b) => FINISHED.includes(b.state) && b.counts.sent > 0)
    .toSorted((a, b) => (b.finished_at ?? b.updated_at).localeCompare(a.finished_at ?? a.updated_at))
}

export function LastSent({ items }: { items: Broadcast[] }) {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const percent = usePercent()
  const at = useScoped()
  const products = useProducts()
  const sent = sentOnes(items)
  const last = sent[0]
  if (!last) return null
  const same = sent.filter((b) => b.inbox_id === last.inbox_id)
  const before = same[1]
  const history = same.slice(0, 6).toReversed()
  const product = productOf(products, last.inbox_id)?.inbox.name
  const name = last.name
  const when = last.finished_at && formatShort(last.finished_at, i18n.locale)
  const people = (n: number) => plural(n, { one: "# person", other: "# people" })
  const mails = (n: number) => plural(n, { one: "# mail", other: "# mails" })
  const figures: { key: Key; label: string; unit: (n: number) => string; goodDown?: boolean }[] = [
    { key: "sent", label: t({ message: "Sent", context: "broadcast state" }), unit: people },
    ...(last.click_tracking ? [{ key: "clicked" as Key, label: t`Clicked`, unit: people }] : []),
    { key: "replied", label: t`Replied`, unit: people },
    { key: "unsubscribed", label: t`Unsubscribed`, unit: people, goodDown: true },
    { key: "bounced", label: t`Bounced`, unit: mails, goodDown: true },
    { key: "complained", label: t`Reported as spam`, unit: people, goodDown: true },
  ]
  const prior = before?.name
  return (
    <Box
      title={<Trans>Last sent: {name}</Trans>}
      note={[product, when, prior && t`compared with ${prior}`].filter(Boolean).join(" · ")}
      actions={
        <Link to={at(broadcastLink(last.id))} className="text-muted-foreground underline-offset-4 hover:underline">
          <Trans>Report</Trans> →
        </Link>
      }
      foot={
        history.length > 1 && (
          <p>
            <Trans>Lines show this product's last broadcasts; the last point is this one.</Trans>
          </p>
        )
      }
    >
      <ul className="grid grid-cols-2 divide-x divide-y sm:grid-cols-3 xl:grid-cols-6 xl:divide-y-0">
        {figures.map((f) => {
          const count = last.counts[f.key]
          const value = f.key === "sent" ? num(count) : percent(rate(last, f.key))
          const diff = before && f.key !== "sent" ? rate(last, f.key) - rate(before, f.key) : undefined
          const more = before && f.key === "sent" ? count - before.counts.sent : 0
          return (
            <li key={f.key} className="flex flex-col gap-1 p-4 text-sm">
              <span className="text-muted-foreground">{f.label}</span>
              <span className="text-xl font-medium tabular-nums">{value}</span>
              <span className="flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
                {diff !== undefined && <Points value={diff} goodDown={f.goodDown} />}
                {f.key === "sent" ? (
                  more !== 0 && (
                    <span className={more > 0 ? "text-good" : "text-late"}>
                      {more > 0 ? "+" : "−"}
                      {num(Math.abs(more))}
                    </span>
                  )
                ) : (
                  <span>· {f.unit(count)}</span>
                )}
              </span>
              <Spark
                className="mt-1 h-6 w-full"
                data={history.map((b) => (f.key === "sent" ? b.counts.sent : rate(b, f.key)))}
              />
            </li>
          )
        })}
      </ul>
    </Box>
  )
}
