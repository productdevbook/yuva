import { Trans, useLingui } from "@lingui/react/macro"

import { Button } from "@/components/ui/button"
import { PanelDialog } from "@/components/PanelDialog"
import { lineDiff } from "@/features/help/lineDiff"
import { cn } from "@/lib/utils"

const MARK = { same: " ", add: "+", del: "−" }
const MAX = 3000

export function Compare({
  published,
  draft,
  onClose,
}: {
  published: { title: string; body: string }
  draft: { title: string; body: string }
  onClose: () => void
}) {
  const { t } = useLingui()
  const before = `${published.title}\n\n${published.body}`
  const after = `${draft.title}\n\n${draft.body}`
  const big = before.split("\n").length > MAX || after.split("\n").length > MAX
  const lines = big ? [] : lineDiff(before, after)
  const same = !big && lines.every((l) => l.kind === "same")
  return (
    <PanelDialog
      title={t`Compare with published`}
      description={t`Lines removed from the published copy are red, lines the draft adds are green.`}
      onClose={onClose}
      className="sm:max-w-3xl"
    >
      {big ? (
        <p className="text-sm text-muted-foreground">
          <Trans>This article is too long to compare here.</Trans>
        </p>
      ) : same ? (
        <p className="text-sm text-muted-foreground">
          <Trans>The draft is the same as the published copy.</Trans>
        </p>
      ) : (
        <pre
          dir="auto"
          aria-label={t`Differences`}
          className="max-h-[60vh] overflow-auto rounded-lg border bg-band py-2 text-xs/5 whitespace-pre-wrap"
        >
          {lines.map((l, i) => (
            <span
              key={i}
              className={cn(
                "flex gap-2 px-3",
                l.kind === "add" && "bg-good/10 text-good",
                l.kind === "del" && "bg-late/10 text-late"
              )}
            >
              <span aria-hidden className="w-3 shrink-0 select-none">
                {MARK[l.kind]}
              </span>
              <span className="min-w-0 flex-1 wrap-anywhere">{l.text || " "}</span>
            </span>
          ))}
        </pre>
      )}
      <div className="flex justify-end">
        <Button variant="outline" onClick={onClose}>
          <Trans>Close</Trans>
        </Button>
      </div>
    </PanelDialog>
  )
}
