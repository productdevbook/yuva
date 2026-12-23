import { Trans, useLingui } from "@lingui/react/macro"
import { GlobeIcon } from "lucide-react"

import { ProductMark } from "@/components/ProductMark"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useDocsSites, type DocsScope } from "@/features/docs/queries"
import { Box } from "@/features/public/Box"
import { Helpful } from "@/features/public/Helpful"
import { host } from "@/features/public/kinds"
import { RangeChoice } from "@/features/public/Tiles"
import { useAddress } from "@/hooks/use-address"
import { productOf, useProducts } from "@/lib/products"
import { cn } from "@/lib/utils"

export function DocsTop({ scope }: { scope: DocsScope }) {
  const { t, i18n } = useLingui()
  const { set } = useAddress()
  const products = useProducts()
  const sites = useDocsSites(scope.inboxId, scope.days).data ?? []
  const number = new Intl.NumberFormat(i18n.locale)
  const hide = "max-lg:hidden"
  return (
    <>
      {sites.length > 0 && (
        <Box
          title={<Trans>Sites</Trans>}
          side={<RangeChoice value={scope.days} onChange={(d) => set({ days: d === 30 ? "" : String(d) })} />}
        >
          <Table
            aria-label={t`Sites`}
            className="[&_td:first-child]:ps-4 [&_td:last-child]:pe-4 [&_th]:h-9 [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground [&_th:first-child]:ps-4 [&_th:last-child]:pe-4"
          >
            <TableHeader>
              <TableRow>
                <TableHead>
                  <Trans>Site</Trans>
                </TableHead>
                <TableHead className={cn("text-end", hide)}>
                  <Trans>Pages</Trans>
                </TableHead>
                <TableHead className="text-end">
                  <Trans>Found helpful</Trans>
                </TableHead>
                <TableHead className={cn("text-end", hide)}>
                  <Trans>Feedback</Trans>
                </TableHead>
                <TableHead className={cn("text-end", hide)}>
                  <Trans>Discussions</Trans>
                </TableHead>
                <TableHead className="text-end max-sm:hidden">
                  <Trans>Waiting</Trans>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sites.map((s) => {
                const product = productOf(products, s.inbox_id)
                return (
                  <TableRow key={`${s.inbox_id}:${s.origin}`} className="relative">
                    <TableCell className="w-full max-w-0">
                      <span className="flex items-start gap-2">
                        <GlobeIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                        <span className="flex min-w-0 flex-col">
                          <button
                            type="button"
                            onClick={() => set({ site: s.origin === scope.site ? "" : s.origin })}
                            aria-pressed={s.origin === scope.site}
                            className="truncate text-start font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                          >
                            {s.channel_name ?? host(s.origin)}
                          </button>
                          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                            {product && <ProductMark inbox={product.inbox} size="sm" />}
                            <span className="truncate" dir="ltr">
                              {host(s.origin)}
                            </span>
                          </span>
                        </span>
                      </span>
                    </TableCell>
                    <TableCell className={cn("text-end tabular-nums", hide)}>{number.format(s.pages)}</TableCell>
                    <TableCell className="text-end tabular-nums">
                      <Helpful up={s.up} down={s.down} votes />
                    </TableCell>
                    <TableCell className={cn("text-end tabular-nums", hide)}>
                      {s.open_feedback > 0 ? (
                        <span className="font-medium">
                          <Trans>{number.format(s.open_feedback)} open</Trans>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          <Trans>None</Trans>
                        </span>
                      )}
                    </TableCell>
                    <TableCell className={cn("text-end tabular-nums", hide)}>{number.format(s.open_threads)}</TableCell>
                    <TableCell className="text-end whitespace-nowrap max-sm:hidden">
                      {s.unanswered_threads + s.pending_posts > 0 ? (
                        <span className="text-warn">
                          <Trans>
                            {s.unanswered_threads} unanswered · {s.pending_posts} waiting
                          </Trans>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          <Trans>Nothing waiting</Trans>
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </Box>
      )}
    </>
  )
}
