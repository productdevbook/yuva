import { Plural, Trans } from "@lingui/react/macro"
import { ChevronRightIcon, CircleAlertIcon, CircleCheckIcon, TriangleAlertIcon } from "lucide-react"

import { LinkButton } from "@/components/LinkButton"
import { Button } from "@/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { byUrgency, fixOf, type Spot } from "@/features/broadcasts/review"
import { useItemText } from "@/features/broadcasts/reviewText"
import { useDesign } from "@/features/designs/designQueries"
import type { Broadcast, BroadcastReview, BroadcastReviewItem } from "@/lib/api"

export function CheckIcon({ status }: { status: BroadcastReviewItem["status"] }) {
  if (status === "ok") return <CircleCheckIcon className="text-good" />
  if (status === "warning") return <TriangleAlertIcon className="text-warn" />
  return <CircleAlertIcon className="text-late" />
}

export function Checklist({
  b,
  review,
  onFix,
}: {
  b: Broadcast
  review: BroadcastReview
  onFix: (spot: Spot) => void
}) {
  const { titles, problem } = useItemText(b, review)
  const doc = useDesign(b.design_id ?? "").data?.document
  const items = byUrgency(review.items)
  const open = items.filter((it) => it.status !== "ok")
  const passed = items.length - open.length
  return (
    <div className="flex flex-col gap-3">
      {open.length > 0 && (
        <ul className="flex flex-col gap-3">
          {open.map((it) => {
            const text = problem(it)
            const fix = fixOf(b, it.key, doc)
            return (
              <li
                key={it.key}
                className="flex items-start gap-2.5 text-sm [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0"
              >
                <CheckIcon status={it.status} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span>
                    {titles[it.key]}
                    <span className="sr-only">
                      {" "}
                      {it.status === "warning" ? <Trans>Check</Trans> : <Trans>Not ready</Trans>}
                    </span>
                  </span>
                  {text && <span className="text-muted-foreground">{text}</span>}
                </span>
                {fix &&
                  ("to" in fix ? (
                    <LinkButton variant="outline" size="sm" to={fix.to}>
                      <Trans>Fix</Trans>
                    </LinkButton>
                  ) : (
                    <Button type="button" variant="outline" size="sm" onClick={() => onFix(fix.spot)}>
                      <Trans>Fix</Trans>
                    </Button>
                  ))}
              </li>
            )
          })}
        </ul>
      )}
      {passed > 0 && (
        <Collapsible className="group/passed flex flex-col gap-2">
          <CollapsibleTrigger className="flex w-fit items-center gap-1.5 rounded-md text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
            <ChevronRightIcon className="size-4 transition-transform group-data-open/passed:rotate-90 rtl:-scale-x-100" />
            <Plural value={passed} one="# check passed" other="# checks passed" />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className="flex flex-col gap-2 ps-0.5">
              {items
                .filter((it) => it.status === "ok")
                .map((it) => (
                  <li key={it.key} className="flex items-center gap-2.5 text-sm [&>svg]:size-4 [&>svg]:shrink-0">
                    <CheckIcon status="ok" />
                    {titles[it.key]}
                  </li>
                ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  )
}
