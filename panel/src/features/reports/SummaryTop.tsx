import { Trans, useLingui } from "@lingui/react/macro"
import { ClockIcon, InboxIcon, MessageSquarePlusIcon, UsersIcon } from "lucide-react"
import { Link } from "react-router"

import { Wait } from "@/components/Wait"
import type { Home } from "@/features/overview/data"
import { formatSpan } from "@/lib/format"
import { productColor, productOf, useProducts } from "@/lib/products"

export function periodTitle(home: Home, locale: string) {
  const day = (iso: string) => new Date(iso)
  const until = new Date(day(home.period.until).getTime() - 1)
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }).formatRange(
    day(home.period.since),
    until
  )
}

function Cell({ icon, value, label }: { icon: React.ReactNode; value: string; label: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-0.5 px-4 py-4 text-center [&_svg]:size-4">
      <span className="flex items-center gap-1.5 text-lg font-medium tabular-nums">
        {icon}
        {value}
      </span>
      <span className="text-muted-foreground">{label}</span>
    </div>
  )
}

export function SummaryTop({ home, visitors }: { home: Home; visitors?: number }) {
  const { t, i18n } = useLingui()
  const products = useProducts() ?? []
  const number = new Intl.NumberFormat(i18n.locale)
  const reply = home.activity.median_first_reply_seconds
  const waiting = home.products
    .map((p) => ({ product: productOf(products, p.inbox_id), n: p.waiting }))
    .filter((p) => p.product && p.n > 0)
    .toSorted((a, b) => b.n - a.n)
  const most = Math.max(1, ...waiting.map((p) => p.n))
  const longest = home.inbox.waiting_conversations.toSorted((a, b) => a.since.localeCompare(b.since)).slice(0, 5)
  return (
    <>
      <section aria-label={t`Overview`} className="overflow-hidden rounded-lg border">
        <h2 className="border-b bg-band px-4 py-2.5 font-medium">
          <Trans>Overview</Trans>
        </h2>
        <div className="grid grid-cols-2 divide-x md:grid-cols-4 [&>*:nth-child(n+3)]:max-md:border-t">
          <Cell
            icon={<InboxIcon className="text-late" />}
            value={number.format(home.inbox.waiting)}
            label={<Trans>Waiting for a reply</Trans>}
          />
          <Cell
            icon={<MessageSquarePlusIcon className="text-good" />}
            value={number.format(home.activity.conversations)}
            label={<Trans>New conversations</Trans>}
          />
          <Cell
            icon={<ClockIcon className="text-primary" />}
            value={reply === undefined ? "—" : formatSpan(reply, i18n.locale)}
            label={<Trans>First reply, median</Trans>}
          />
          <Cell
            icon={<UsersIcon className="text-muted-foreground" />}
            value={visitors === undefined ? "—" : number.format(visitors)}
            label={<Trans>Visitors</Trans>}
          />
        </div>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="flex flex-col gap-3 rounded-lg border p-4">
          <h2 className="font-medium">
            <Trans>Waiting by product</Trans>
          </h2>
          {waiting.length === 0 ? (
            <p className="text-muted-foreground">
              <Trans>Nobody is waiting.</Trans>
            </p>
          ) : (
            <ul className="flex flex-col gap-2">
              {waiting.map(({ product, n }) => (
                <li key={product!.id}>
                  <Link
                    to={`/inbox?product=${encodeURIComponent(product!.id)}`}
                    className="-mx-2 grid grid-cols-[minmax(0,10rem)_1fr_2rem] items-center gap-3 rounded-md px-2 py-1 hover:bg-muted"
                  >
                    <span className="truncate">{product!.inbox.name}</span>
                    <span className="h-2 overflow-hidden rounded-full bg-muted">
                      <span
                        className="block h-full rounded-full"
                        style={{ width: `${(n / most) * 100}%`, background: productColor(product!.inbox) }}
                      />
                    </span>
                    <span className="text-end font-medium tabular-nums">{number.format(n)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="flex flex-col gap-3 rounded-lg border p-4">
          <h2 className="font-medium">
            <Trans>Waiting longest</Trans>
          </h2>
          {longest.length === 0 ? (
            <p className="text-muted-foreground">
              <Trans>Nobody is waiting.</Trans>
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {longest.map((c) => (
                <li key={c.id}>
                  <Link
                    to={`/inbox/${c.id}`}
                    className="-mx-2 flex items-baseline gap-3 rounded-md px-2 py-1 hover:bg-muted"
                  >
                    <span className="min-w-0 flex-1 truncate">{c.subject || c.preview}</span>
                    <span className="shrink-0 font-medium">
                      <Wait since={c.since} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}
