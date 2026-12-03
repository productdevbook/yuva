import { Trans, useLingui } from "@lingui/react/macro"
import { InfoIcon } from "lucide-react"

import { Kbd } from "@/components/common/Kbd"
import { Button } from "@/components/ui/button"

export function PreviewBar({
  pager,
  onShortcuts,
  shortcutsTestId = "preview-shortcuts",
  details,
  children,
  testId,
}: {
  pager: React.ReactNode
  onShortcuts?: () => void
  shortcutsTestId?: string
  details?: { open: boolean; onToggle: () => void; className?: string }
  children?: React.ReactNode
  testId?: string
}) {
  const { t } = useLingui()
  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b border-hairline px-2.5" data-testid={testId}>
      {pager}
      <span className="grow" />
      {children}
      {details && (
        <Button
          variant="plain"
          size="icon-bar"
          className={details.className}
          aria-label={t`Details panel`}
          title={t`Details`}
          aria-expanded={details.open}
          onClick={details.onToggle}
          data-testid="details-toggle"
        >
          <InfoIcon aria-hidden />
        </Button>
      )}
      {onShortcuts && (
        <Button
          variant="plain"
          size="bar"
          onClick={onShortcuts}
          aria-keyshortcuts="?"
          title={t`Keyboard shortcuts (?)`}
          data-testid={shortcutsTestId}
        >
          <Trans>Shortcuts</Trans>
          <Kbd look="key">?</Kbd>
        </Button>
      )}
    </header>
  )
}
