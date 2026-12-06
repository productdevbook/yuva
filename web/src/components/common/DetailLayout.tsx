import { useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer"
import { Textarea } from "@/components/ui/textarea"
import { useIsPhone } from "@/hooks/use-media-query"
import { Dot } from "@/components/common/Dot"
import { cn } from "@/lib/utils"

export function DetailLayout({
  header,
  panel,
  panelOpen = true,
  onPanelOpenChange,
  panelLabel,
  fill,
  pane,
  wide,
  flush,
  sheet: asSheet,
  testId,
  children,
}: {
  header?: React.ReactNode
  panel?: React.ReactNode
  panelOpen?: boolean
  onPanelOpenChange?: (open: boolean) => void
  panelLabel?: string
  fill?: boolean
  pane?: boolean
  wide?: boolean
  flush?: boolean
  sheet?: boolean
  testId?: string
  children: React.ReactNode
}) {
  const { t } = useLingui()
  const phone = useIsPhone()
  const sheet = (phone || !!asSheet) && !!onPanelOpenChange
  const Main = flush ? "div" : "main"
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid={testId}>
      {header}
      <div className={cn("flex min-h-0 min-w-0 flex-1 phone:flex-col", !fill && "phone:overflow-y-auto")}>
        <Main
          className={cn(
            "min-w-0 flex-1 phone:flex-none",
            fill ? "flex min-h-0 flex-col phone:flex-1" : "overflow-y-auto phone:overflow-visible"
          )}
        >
          <div
            className={cn(
              "mx-auto flex w-full flex-col",
              pane ? "max-w-none" : wide ? "max-w-page" : "max-w-detail",
              pane
                ? "min-h-0 flex-1"
                : flush
                  ? "gap-6 pe-6 phone:pe-0 phone:pb-6"
                  : fill
                    ? "min-h-0 flex-1 gap-3 px-6 pt-5 pb-4 phone:px-3 phone:pt-3 phone:pb-page-end"
                    : "pb-page-end gap-6 px-6 pt-6 phone:px-4 phone:pt-4"
            )}
          >
            {children}
          </div>
        </Main>
        {panel && !sheet && panelOpen && panel}
      </div>
      {panel && sheet && (
        <Drawer open={panelOpen} onOpenChange={(o) => onPanelOpenChange?.(o)} showSwipeHandle>
          <DrawerContent className="max-h-vh-90" data-testid="properties-sheet">
            <DrawerTitle className="sr-only">{panelLabel ?? t`Details`}</DrawerTitle>
            <div className="flex min-h-0 flex-col overflow-y-auto [&>aside]:w-full [&>aside]:border-0">{panel}</div>
          </DrawerContent>
        </Drawer>
      )}
    </div>
  )
}

export function DetailTitle({
  value,
  onSave,
  label,
  className,
  testId,
}: {
  value: string
  onSave?: (value: string) => void
  label?: string
  className?: string
  testId?: string
}) {
  const { t } = useLingui()
  const [draft, setDraft] = useState(value)
  const [seen, setSeen] = useState(value)
  if (seen !== value) {
    setSeen(value)
    setDraft(value)
  }
  const style = cn("m-0 text-detail break-words", className)
  if (!onSave)
    return (
      <h1 className={style} data-testid={testId}>
        {value}
      </h1>
    )
  const commit = () => {
    const next = draft.trim()
    if (!next) setDraft(value)
    else if (next !== value) onSave(next)
  }
  return (
    <h1 className="m-0">
      <Textarea
        rows={1}
        value={draft}
        onChange={(e) => setDraft(e.target.value.replace(/\n/g, " "))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault()
            e.currentTarget.blur()
          } else if (e.key === "Escape") {
            setDraft(value)
          }
        }}
        aria-label={label ?? t`Title`}
        className={cn(
          style,
          "-mx-1.5 min-h-0 resize-none rounded-md border-transparent bg-transparent px-1.5 py-0 hover:border-transparent hover:bg-row-hover focus-visible:ring-0 md:text-detail"
        )}
        data-testid={testId}
      />
    </h1>
  )
}

export function DetailHead({
  product,
  meta,
  title,
  testId,
  children,
}: {
  product?: { name: string; color?: string }
  meta?: React.ReactNode
  title: string
  testId?: string
  children?: React.ReactNode
}) {
  return (
    <header className="flex flex-col gap-2">
      {(product || meta) && (
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-small text-muted-foreground">
          {product && (
            <>
              <Dot color={product.color} className="size-1.75 rounded-full" />
              <span className="truncate">{product.name}</span>
            </>
          )}
          {meta}
        </div>
      )}
      <DetailTitle value={title} className="text-balance" testId={testId} />
      {children}
    </header>
  )
}
