import { Trans } from "@lingui/react/macro"

import { ErrorLine } from "@/components/common/ErrorLine"
import { compactFields } from "@/components/common/SettingsGroup"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function FormPage({
  title,
  description,
  submit,
  onSubmit,
  onCancel,
  cancel,
  busy,
  ready = true,
  error,
  footer,
  inline,
  className,
  testId,
  children,
}: {
  title?: React.ReactNode
  description?: React.ReactNode
  submit: React.ReactNode
  onSubmit: () => void
  onCancel?: () => void
  cancel?: React.ReactNode
  busy?: boolean
  ready?: boolean
  error?: unknown
  footer?: React.ReactNode
  inline?: boolean
  className?: string
  testId?: string
  children: React.ReactNode
}) {
  return (
    <form
      className={cn(
        "flex w-full min-w-0 flex-col gap-5",
        inline ? "border-y border-hairline py-4" : "mx-auto max-w-form",
        compactFields,
        className
      )}
      onSubmit={(e) => {
        e.preventDefault()
        if (ready && !busy) onSubmit()
      }}
      data-testid={testId}
    >
      {(title || description) && (
        <header className="flex flex-col gap-0.5">
          {title && <h2 className="m-0 text-section font-medium">{title}</h2>}
          {description && <p className="m-0 text-caption text-muted-foreground">{description}</p>}
        </header>
      )}
      <div className="flex min-w-0 flex-col gap-4 [&_[data-slot=field-description]]:text-caption">{children}</div>
      <footer className="flex flex-wrap items-center gap-2">
        <ErrorLine error={error} className="basis-full" />
        {footer ?? (
          <>
            <Button
              variant="ink"
              type="submit"
              size="bar"
              disabled={!ready || busy}
              data-testid={testId ? `${testId}-submit` : undefined}
            >
              {submit}
            </Button>
            {onCancel && (
              <Button type="button" size="bar" variant="line" onClick={onCancel}>
                {cancel ?? <Trans>Cancel</Trans>}
              </Button>
            )}
          </>
        )}
      </footer>
    </form>
  )
}

export function FormGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2">{children}</div>
}
