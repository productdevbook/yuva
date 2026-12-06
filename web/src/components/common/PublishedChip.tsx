import { Trans } from "@lingui/react/macro"

import { ShortcutTip } from "@/components/shell/ShortcutTip"
import { cn } from "@/lib/utils"

export function PublishedChip({
  published,
  title,
  testId,
  children,
}: {
  published: boolean
  title: string
  testId?: string
  children?: React.ReactNode
}) {
  return (
    <ShortcutTip label={title}>
      <span
        className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md border border-hairline px-2 text-caption text-fg2"
        data-testid={testId}
      >
        <span aria-hidden className={cn("size-1.5 rounded-full", published ? "bg-ok" : "bg-faint")} />
        {children}
        {published ? <Trans>Published</Trans> : <Trans>Unpublished</Trans>}
      </span>
    </ShortcutTip>
  )
}
