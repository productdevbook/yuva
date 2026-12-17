import { Trans, useLingui } from "@lingui/react/macro"
import { InboxIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { Bars } from "@/components/Bars"
import { Button } from "@/components/ui/button"
import { LinkButton } from "@/components/LinkButton"
import { useInboxLink } from "@/features/inbox/address"
import { useConversations } from "@/features/inbox/queries"
import { ConversationItem } from "@/features/linked/ConversationItem"
import { Box } from "@/features/public/Box"
import { usePageViews } from "@/features/public/usePageViews"
import { RangeChoice, rangeOf, Tiles } from "@/features/public/Tiles"
import { LinkIdea } from "@/features/roadmap/LinkIdea"
import { ideasIn, useIdeas, type Board } from "@/features/roadmap/queries"
import { useAddress } from "@/hooks/use-address"
import { useMinute } from "@/lib/sla"

const DAY = 86_400_000
const SHOWN = 4

function Unlinked({ board }: { board: Board }) {
  const { t } = useLingui()
  const inboxLink = useInboxLink()
  const list = useConversations({ kind: ["feedback"], inbox_id: board.inbox_id, idea: "none" })
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  const [linking, setLinking] = useState<string>()
  if (items.length === 0) return null
  return (
    <Box
      icon={<InboxIcon />}
      title={<Trans>Feedback not linked to an idea</Trans>}
      label={t`Feedback not linked to an idea`}
      foot={
        <>
          <span className="me-auto">
            <Trans>Feedback about this product that belongs to no idea yet.</Trans>
          </span>
          <Link to={inboxLink({ kind: "feedback" })} className="font-medium text-foreground hover:underline">
            <Trans>All feedback</Trans>
          </Link>
        </>
      }
    >
      <ul className="flex flex-col divide-y px-4">
        {items.slice(0, SHOWN).map((c) => (
          <ConversationItem key={c.id} c={c} to={inboxLink({}, c.id)}>
            {() => (
              <>
                <Button variant="outline" size="sm" onClick={() => setLinking(c.id)}>
                  <Trans>Link to an idea</Trans>
                </Button>
                <LinkButton variant="outline" size="sm" to={inboxLink({}, c.id)}>
                  <Trans>Open</Trans>
                </LinkButton>
              </>
            )}
          </ConversationItem>
        ))}
      </ul>
      {linking && <LinkIdea id={linking} inboxId={board.inbox_id} onClose={() => setLinking(undefined)} />}
    </Box>
  )
}

function Recent({ boards }: { boards: Board[] }) {
  const { t, i18n } = useLingui()
  const { params, set } = useAddress()
  const now = useMinute()
  const days = rangeOf(params.get("days"))
  const board_id = boards.length === 1 ? boards[0].id : undefined
  const fresh = ideasIn(useIdeas({ board_id, state: "published", stage: "ideas" }), boards)
  const shipped = ideasIn(useIdeas({ board_id, state: "published", stage: "shipped" }), boards)
  const planned = ideasIn(useIdeas({ board_id, state: "published", stage: "planned" }), boards)
  const working = ideasIn(useIdeas({ board_id, state: "published", stage: "in_progress" }), boards)
  const views = usePageViews(
    boards.map((b) => b.analytics_property_id),
    days
  )
  const since = now - days * DAY
  const within = (iso?: string) => !!iso && Date.parse(iso) >= since
  const pending = boards.reduce((n, b) => n + b.counts.pending, 0)
  const number = new Intl.NumberFormat(i18n.locale)
  const asked = [...fresh, ...planned, ...working]
    .filter((d) => (d.linked_count ?? 0) > 0)
    .toSorted((a, b) => (b.linked_count ?? 0) - (a.linked_count ?? 0))
    .slice(0, 3)
  return (
    <Box
      title={<Trans>Last {days} days</Trans>}
      side={<RangeChoice value={days} onChange={(d) => set({ days: d === 30 ? "" : String(d) })} />}
    >
      <Tiles
        tiles={[
          {
            key: "new",
            value: number.format(fresh.filter((d) => within(d.created_at)).length),
            label: pending ? (
              <Trans>new ideas, {number.format(pending)} waiting for approval</Trans>
            ) : (
              <Trans>new ideas</Trans>
            ),
          },
          {
            key: "shipped",
            value: number.format(shipped.filter((d) => within(d.stage_changed_at)).length),
            label: <Trans>ideas shipped</Trans>,
          },
          ...(views === undefined
            ? []
            : [{ key: "views", value: number.format(views), label: <Trans>page views</Trans> }]),
        ]}
      />
      {asked.length > 0 && (
        <div className="flex flex-col gap-1 border-t px-4 py-3">
          <h3 className="text-xs text-muted-foreground">
            <Trans>Most asked for</Trans>
          </h3>
          <Bars
            label={t`Most asked for`}
            rows={asked.map((d) => ({
              key: d.id,
              label: d.title,
              value: d.linked_count ?? 0,
              shown: t`${d.linked_count ?? 0} linked`,
            }))}
          />
        </div>
      )}
    </Box>
  )
}

export function BoardBottom({ boards }: { boards: Board[] }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {boards.length === 1 && <Unlinked board={boards[0]} />}
      <Recent boards={boards} />
    </div>
  )
}
