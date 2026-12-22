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
import { formatRelative } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

const GRID = "grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"

export function DesignGridSkeleton() {
  return (
    <div aria-hidden className={GRID}>
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="flex flex-col overflow-hidden rounded-xl border bg-card">
          <Skeleton className="h-40 w-full rounded-none" />
          <div className="p-4">
            <Skeleton className="h-4 w-2/3" />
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
  const many = (products?.length ?? 0) > 1
  return (
    <div className="flex flex-col gap-3">
      {selection && selection.count === 0 && (
        <label className="flex w-fit items-center gap-2 text-[13px] text-ink-quiet">
          <Checkbox
            aria-label={t`Select all designs shown`}
            checked={selection.all}
            indeterminate={selection.count > 0 && !selection.all}
            onCheckedChange={selection.toggleAll}
          />
          <Trans>Select all</Trans>
        </label>
      )}
      <ul aria-label={t`Designs`} className={GRID}>
        {rows.map((d) => {
          const name = d.name
          const product = productOf(products, d.inbox_id ?? null)
          const chosen = selection?.has(d.id)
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
              <div className="h-40 overflow-hidden border-b bg-ground px-8 pt-3">
                <DesignThumb id={d.id} inboxId={d.inbox_id} title={t`Preview of ${name}`} />
              </div>
              <div className="flex min-w-0 flex-col gap-0.5 px-4 py-3">
                <Link
                  to={`${designLink(d.id)}${search}`}
                  className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
                >
                  {name}
                </Link>
                <span className="flex min-w-0 items-center gap-2 text-[13px] text-ink-quiet">
                  {many &&
                    (product ? (
                      <span className="flex min-w-0 items-center gap-1.5">
                        <ProductMark inbox={product.inbox} size="sm" />
                        <span className="truncate">{product.inbox.name}</span>
                      </span>
                    ) : (
                      <span className="truncate">
                        <Trans>Every product</Trans>
                      </span>
                    ))}
                  {!d.archived_at && (
                    <span className="ms-auto shrink-0">{formatRelative(d.updated_at, i18n.locale)}</span>
                  )}
                </span>
                {d.for_conversations && (
                  <Pill className="mt-1">
                    <Trans>In conversations</Trans>
                  </Pill>
                )}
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
    </div>
  )
}
