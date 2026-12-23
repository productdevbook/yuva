import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { scoped } from "@/app/places"
import { Box } from "@/components/Box"
import { Pill, type PillTone } from "@/components/Pill"
import { useBroadcasts } from "@/features/broadcasts/broadcastQueries"
import type { Home } from "@/features/overview/data"
import { productOf, type Product } from "@/lib/products"

type Line = { id: string; name: string; sub: React.ReactNode; tone: PillTone; state: React.ReactNode }

function Item({ line }: { line: Line }) {
  return (
    <Link
      to={`/broadcasts/${line.id}`}
      className="flex min-h-[52px] items-center gap-3 border-t px-4 py-2 outline-none first:border-t-0 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium" dir="auto">
          {line.name}
        </span>
        <span className="truncate text-[13px] text-ink-quiet">{line.sub}</span>
      </span>
      <Pill tone={line.tone}>{line.state}</Pill>
    </Link>
  )
}

export function Campaigns({ home, products, productId = "" }: { home: Home; products: Product[]; productId?: string }) {
  const { t, i18n } = useLingui()
  const scheduled = useBroadcasts(productId, ["scheduled"], "once").data?.pages[0]?.items ?? []
  const drafts = useBroadcasts(productId, ["draft"], "once").data?.pages[0]?.items ?? []
  const last = home.broadcasts?.last_sent
  const when = new Intl.DateTimeFormat(i18n.locale, {
    day: "numeric",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  })
  const day = new Intl.DateTimeFormat(i18n.locale, { day: "numeric", month: "long" })
  const product = (id: string) => productOf(products, id)?.inbox.name
  const join = (...parts: React.ReactNode[]) => parts.filter(Boolean).flatMap((p, i) => (i ? [" · ", p] : [p]))
  const lines: Line[] = [
    ...scheduled.slice(0, 1).map((b) => ({
      id: b.id,
      name: b.name || t`Untitled broadcast`,
      sub: join(
        product(b.inbox_id),
        b.scheduled_at && when.format(new Date(b.scheduled_at)),
        b.counts.recipients > 0 && <Plural value={b.counts.recipients} one="# person" other="# people" />
      ),
      tone: "info" as const,
      state: t`Scheduled`,
    })),
    ...drafts.slice(0, 1).map((b) => ({
      id: b.id,
      name: b.name || t`Untitled broadcast`,
      sub: join(product(b.inbox_id), b.subject || t`No subject yet`),
      tone: "neutral" as const,
      state: t`Draft`,
    })),
    ...(last
      ? [
          {
            id: last.id,
            name: last.name,
            sub: join(
              product(last.inbox_id),
              day.format(new Date(last.sent_at)),
              <>
                {last.click_tracking && (
                  <>
                    <Plural value={last.clicked} one="# click" other="# clicks" />,{" "}
                  </>
                )}
                <Plural value={last.replied} one="# reply" other="# replies" />
              </>
            ),
            tone: "good" as const,
            state: t({ message: "Sent", context: "broadcast state" }),
          },
        ]
      : []),
  ]
  return (
    <Box
      label={t`Campaigns`}
      title={<Trans>Campaigns</Trans>}
      actions={
        <Link to={scoped("/broadcasts", productId)} className="text-[13px] font-medium text-link hover:underline">
          <Trans>Broadcasts</Trans>
        </Link>
      }
    >
      {lines.length ? (
        lines.map((line) => <Item key={line.id} line={line} />)
      ) : (
        <p className="px-4 py-8 text-center text-ink-quiet">
          <Trans>Nothing sent yet.</Trans>
        </p>
      )}
    </Box>
  )
}
