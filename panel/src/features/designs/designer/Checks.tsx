import { Trans, useLingui } from "@lingui/react/macro"
import { CircleAlertIcon, CircleCheckIcon, TriangleAlertIcon } from "lucide-react"

import { Progress } from "@/components/ui/progress"
import { findBlock, type Doc } from "@/features/designs/doc"
import { isWarning, useBlockNames, useIssueText } from "@/features/designs/text"
import type { EmailDesignIssue } from "@/lib/api"
import { formatBytes } from "@/lib/format"
import { cn } from "@/lib/utils"

const CLIP = 102 * 1024
const NEAR = 90 * 1024

export function Checks({
  size,
  issues,
  doc,
  onShow,
}: {
  size: number | undefined
  issues: EmailDesignIssue[]
  doc: Doc
  onShow: (issue: EmailDesignIssue) => void
}) {
  const { t, i18n } = useLingui()
  const text = useIssueText()
  const names = useBlockNames()
  const used = formatBytes(size ?? 0, i18n.locale)
  const limit = formatBytes(CLIP, i18n.locale)
  return (
    <div className="flex flex-col gap-5 text-sm">
      {issues.length === 0 ? (
        <p className="flex items-center gap-2">
          <CircleCheckIcon className="size-4 text-good" />
          <Trans>No problems found.</Trans>
        </p>
      ) : (
        <ul className="flex flex-col">
          {issues.map((i, n) => {
            const block = i.block_id ? findBlock(doc, i.block_id) : null
            return (
              <li key={n} className="border-b last:border-b-0">
                <button
                  type="button"
                  className="flex w-full gap-2 py-3 text-start outline-none hover:underline focus-visible:underline"
                  onClick={() => onShow(i)}
                >
                  {isWarning(i) ? (
                    <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warn" aria-label={t`Check`} />
                  ) : (
                    <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-late" aria-label={t`Fix`} />
                  )}
                  <span>
                    {block && <span className="font-medium">{names[block.type]}: </span>}
                    {text(i)}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {size !== undefined && (
        <div className="flex flex-col gap-2">
          <p className={cn("flex justify-between", size > CLIP ? "text-late" : size > NEAR && "text-warn")}>
            <span className="font-medium">
              <Trans>Size</Trans>
            </span>
            <span className="tabular-nums">
              <Trans>
                {used} of {limit}
              </Trans>
            </span>
          </p>
          <Progress aria-label={t`Size`} value={Math.min(100, (size / CLIP) * 100)} />
          <p className="text-muted-foreground">
            <Trans>Gmail cuts mails off at about 102 KB of HTML, hiding the unsubscribe link.</Trans>
          </p>
        </div>
      )}
    </div>
  )
}
