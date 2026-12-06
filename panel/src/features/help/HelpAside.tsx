import { Trans, useLingui } from "@lingui/react/macro"

import { Side } from "@/components/Side"
import { Button } from "@/components/ui/button"
import { useHelpReport } from "@/features/help/centerQueries"
import { collectionName } from "@/features/help/text"
import { useAddress } from "@/hooks/use-address"
import type { HelpCenter, HelpCollection } from "@/lib/api"
import { cn } from "@/lib/utils"

const GAPS = 5
const SCRUBBED = "(scrubbed)"
const row =
  "flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-start outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"

function ordered(collections: HelpCollection[]) {
  const byPosition = collections.toSorted((a, b) => a.position - b.position)
  const tops = byPosition.filter((c) => !c.parent_id || !collections.some((p) => p.id === c.parent_id))
  return tops.flatMap((top) => [
    { c: top, nested: false },
    ...byPosition.filter((c) => c.parent_id === top.id).map((c) => ({ c, nested: true })),
  ])
}

function CollectionList({
  center,
  collections,
  onManage,
}: {
  center: HelpCenter
  collections: HelpCollection[]
  onManage: () => void
}) {
  const { i18n } = useLingui()
  const { params, set } = useAddress()
  const current = params.get("tab") ? null : (params.get("collection") ?? "")
  const number = new Intl.NumberFormat(i18n.locale)
  const pick = (id: string) => set({ tab: "", q: "", state: "", days: "", collection: id })
  return (
    <Side title={<Trans>Collections</Trans>}>
      {collections.length > 0 && (
        <ul className="-mx-2 flex flex-col">
          <li>
            <button
              type="button"
              aria-pressed={current === ""}
              className={cn(row, current === "" && "bg-muted font-medium")}
              onClick={() => pick("")}
            >
              <span className="flex-1 truncate">
                <Trans>All articles</Trans>
              </span>
              <span className="text-muted-foreground tabular-nums">{number.format(center.counts.articles)}</span>
            </button>
          </li>
          {ordered(collections).map(({ c, nested }) => (
            <li key={c.id}>
              <button
                type="button"
                aria-pressed={current === c.id}
                className={cn(row, nested && "ps-5", current === c.id && "bg-muted font-medium")}
                onClick={() => pick(c.id)}
              >
                <span className="flex-1 truncate" dir="auto">
                  {collectionName(c, i18n.locale, center.default_locale)}
                </span>
                <span className="text-muted-foreground tabular-nums">{number.format(c.article_count)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button variant="ghost" size="sm" className="-ms-2 self-start" onClick={onManage}>
        <Trans>Manage collections</Trans>
      </Button>
    </Side>
  )
}

function Gaps({ center, onWrite, onAll }: { center: HelpCenter; onWrite: (title: string) => void; onAll: () => void }) {
  const { i18n } = useLingui()
  const report = useHelpReport(center.id, 30)
  const gaps = (report.data?.no_result_queries ?? []).filter((q) => q.query !== SCRUBBED).slice(0, GAPS)
  const number = new Intl.NumberFormat(i18n.locale)
  return (
    <Side title={<Trans>Searches with no result</Trans>}>
      {report.data && gaps.length === 0 && (
        <p className="text-muted-foreground">
          <Trans>Every search found something.</Trans>
        </p>
      )}
      {gaps.length > 0 && (
        <ul className="-mx-2 flex flex-col">
          {gaps.map((q) => (
            <li key={`${q.locale}:${q.query}`}>
              <button type="button" className={row} onClick={() => onWrite(q.query)}>
                <span className="flex-1 truncate" dir="auto">
                  {q.query}
                </span>
                <span className="text-muted-foreground tabular-nums">{number.format(q.searches)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button variant="ghost" size="sm" className="-ms-2 self-start" onClick={onAll}>
        <Trans>See the full report</Trans>
      </Button>
    </Side>
  )
}

export function HelpAside({
  center,
  collections,
  box,
  onShow,
  onWrite,
}: {
  center: HelpCenter
  collections: HelpCollection[]
  box: React.ReactNode
  onShow: (part: "collections" | "report") => void
  onWrite: (title: string) => void
}) {
  return (
    <>
      {box}
      <CollectionList center={center} collections={collections} onManage={() => onShow("collections")} />
      <Gaps center={center} onWrite={onWrite} onAll={() => onShow("report")} />
    </>
  )
}
