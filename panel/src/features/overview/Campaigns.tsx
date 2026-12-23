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
    <Link to={`/broadcasts/${line.id}`} className="y-li">
      <span className="y-grow min-w-0">
        <span className="y-t y-el block" dir="auto">
          {line.name}
        </span>
        <span className="y-sub y-el block">{line.sub}</span>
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
        <Link to={scoped("/broadcasts", productId)} className="y-lk y-s13">
          <Trans>Broadcasts</Trans>
        </Link>
      }
    >
      {lines.length ? (
        lines.map((line) => <Item key={line.id} line={line} />)
      ) : (
        <div className="y-empty">
          <p>
            <Trans>Nothing sent yet.</Trans>
          </p>
        </div>
      )}
    </Box>
  )
}
