import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { Pill } from "@/components/Pill"
import { ProductMark } from "@/components/ProductMark"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Skeleton } from "@/components/ui/skeleton"
import { designLink, useRestoreDesign } from "@/features/designs/designQueries"
import { DesignThumb } from "@/features/designs/DesignThumb"
import type { Selection } from "@/hooks/use-selection"
import type { EmailDesignSummary } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { formatShort } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

const GRID = "grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4"

export function DesignGridSkeleton() {
  return (
    <div aria-hidden className={GRID}>
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="flex flex-col overflow-hidden rounded-xl border bg-card">
          <Skeleton className="h-40 w-full rounded-none" />
          <div className="flex flex-col gap-2 px-4 py-3">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function DesignGrid({
  rows,
  cursorId,
  selection,
  search,
}: {
  rows: EmailDesignSummary[]
  cursorId: string | null
  selection?: Selection
  search: string
}) {
  const { t, i18n } = useLingui()
  const errorText = useErrorText()
  const restore = useRestoreDesign()
  const products = useProducts()
  return (
    <ul aria-label={t`Designs`} className={GRID}>
      {rows.map((d) => {
        const name = d.name
        const product = productOf(products, d.inbox_id ?? null)
        const chosen = selection?.has(d.id)
        const when = formatShort(d.updated_at, i18n.locale)
        return (
          <li
            key={d.id}
            data-row-id={d.id}
            data-state={chosen ? "selected" : undefined}
            className={cn(
              "group/card relative flex min-w-0 flex-col overflow-hidden rounded-xl border bg-card transition-colors hover:border-line-strong",
              chosen && "border-brand hover:border-brand",
              cursorId === d.id && !chosen && "border-line-strong"
            )}
          >
            <div className="grid h-40 place-items-center border-b bg-ground">
              <DesignThumb
                id={d.id}
                inboxId={d.inbox_id}
                title={t`Preview of ${name}`}
                className="h-34 w-30 rounded-sm border-0 bg-white shadow-xs"
              />
            </div>
            <div className="flex min-w-0 flex-col gap-1 px-4 py-3">
              <span className="flex min-w-0 items-center gap-2">
                {product && <ProductMark inbox={product.inbox} size="xs" />}
                <Link
                  to={`${designLink(d.id)}${search}`}
                  className="min-w-0 flex-1 truncate font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                >
                  {name}
                </Link>
                {d.archived_at && (
                  <Pill>
                    <Trans>Archived</Trans>
                  </Pill>
                )}
              </span>
              <span className="truncate text-[13px] text-ink-quiet">
                {d.for_conversations ? <Trans>In conversation replies · {when}</Trans> : when}
              </span>
              {d.archived_at && (
                <Button
                  variant="outline"
                  size="sm"
                  className="relative z-1 mt-1 w-fit"
                  disabled={restore.isPending}
                  onClick={() =>
                    restore.mutate(d.id, {
                      onSuccess: () => toast(t`Design restored`),
                      onError: (e) => toast(errorText(e)),
                    })
                  }
                >
                  <Trans>Restore</Trans>
                </Button>
              )}
            </div>
            {selection && (
              <Checkbox
                className={cn(
                  "absolute start-2 top-2 z-1 bg-background",
                  !chosen &&
                    !selection.selecting &&
                    "opacity-0 group-focus-within/card:opacity-100 group-hover/card:opacity-100"
                )}
                aria-label={t`Select ${name}`}
                checked={!!chosen}
                onCheckedChange={(_, { event }) =>
                  selection.toggle(d.id, event instanceof MouseEvent && event.shiftKey)
                }
              />
            )}
          </li>
        )
      })}
    </ul>
  )
}
