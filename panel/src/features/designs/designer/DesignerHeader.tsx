import { Trans, useLingui } from "@lingui/react/macro"
import {
  ChevronRightIcon,
  CircleCheckIcon,
  MonitorIcon,
  MoonIcon,
  PencilIcon,
  Redo2Icon,
  SendIcon,
  SmartphoneIcon,
  TriangleAlertIcon,
  Undo2Icon,
} from "lucide-react"
import { Link, useRouter } from "@hamur/adapter-react"

import { Choices } from "@/components/Choices"
import { IconButton } from "@/components/IconButton"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Toggle } from "@/components/ui/toggle"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import type { SaveStatus } from "@/features/designs/designer/autosave"
import type { useHistory } from "@/features/designs/designer/history"
import { SaveState } from "@/features/designs/designer/SaveState"
import { useQueryString } from "@/hooks/use-query"
import type { EmailDesignIssue } from "@/lib/api"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { mod } from "@/lib/shortcuts"

export type DesignerMode = "edit" | "desktop" | "phone"

export function DesignerHeader({
  name,
  onName,
  onNameDone,
  readOnly,
  phone,
  mode,
  onMode,
  dark,
  onDark,
  status,
  issues,
  history,
  actions,
  rest,
  onChecks,
  onRetry,
  onTest,
  onSaveVersion,
}: {
  name: string
  onName: (name: string) => void
  onNameDone: () => void
  readOnly: boolean
  phone: boolean
  mode: DesignerMode
  onMode: (mode: DesignerMode) => void
  dark: boolean
  onDark: () => void
  status: SaveStatus
  issues: EmailDesignIssue[]
  history: ReturnType<typeof useHistory>
  actions: PageAction[]
  rest: PageAction[][]
  onChecks: () => void
  onRetry: () => void
  onTest: () => void
  onSaveVersion?: () => void
}) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const search = useQueryString()
  const test: PageAction = { id: "design-test", label: t`Send a test`, keys: "s", run: onTest }
  const checks: PageAction = { id: "design-checks", label: t`Checks`, keys: "c", run: onChecks }
  const back: PageAction = {
    id: "design-back",
    label: t`Back to designs`,
    run: () => void navigate(`/broadcasts/designs${search}`),
  }
  usePageActions({
    title: t`Designer`,
    actions: [
      { id: "design-edit", label: t`Edit`, keys: "1", run: () => onMode("edit") },
      { id: "design-desktop", label: t`Preview on a computer`, keys: "2", run: () => onMode("desktop") },
      { id: "design-phone", label: t`Preview on a phone`, keys: "3", run: () => onMode("phone") },
      { id: "design-dark", label: t`Dark mode`, keys: "4", run: onDark },
      checks,
      test,
      ...actions,
      ...rest.flat(),
      back,
    ],
  })
  const modes: [DesignerMode, string, React.ReactNode][] = [
    ["edit", t`Edit`, <PencilIcon key="i" />],
    ["desktop", t`Desktop`, <MonitorIcon key="i" />],
    ["phone", t`Phone`, <SmartphoneIcon key="i" />],
  ]
  const count = issues.length
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2">
      <div className="flex min-w-40 flex-1 flex-col gap-0.5 max-sm:basis-full md:max-w-80">
        <div className="flex min-w-0 items-center gap-1 text-[13px] text-ink-quiet">
          <nav aria-label={t`Breadcrumb`} className="flex shrink-0 items-center gap-1 max-sm:hidden">
            <Link
              to={`/broadcasts/designs${search}`}
              className="rounded outline-none hover:text-ink hover:underline focus-visible:underline"
            >
              <Trans>Designs</Trans>
            </Link>
            <ChevronRightIcon aria-hidden className="size-3.5 rtl:rotate-180" />
          </nav>
          <Input
            aria-label={t`Design name`}
            className="h-7 min-w-0 flex-1 border-transparent px-1.5 text-[13px] font-medium text-ink shadow-none hover:border-input"
            value={name}
            maxLength={200}
            readOnly={readOnly}
            onChange={(e) => onName(e.target.value)}
            onBlur={onNameDone}
          />
        </div>
        <SaveState status={status} onRetry={onRetry} onChecks={onChecks} />
      </div>
      <div className="flex items-center gap-1 md:mx-auto">
        <Choices
          label={t`View`}
          value={mode}
          options={modes.map(([value, label, icon]) => [
            value,
            <span key={value} className="flex items-center gap-1.5" title={label}>
              {icon}
              <span className="sr-only">{label}</span>
            </span>,
          ])}
          onChange={onMode}
        />
        <Toggle variant="outline" size="sm" pressed={dark} onPressedChange={onDark}>
          <MoonIcon />
          <Trans>Dark</Trans>
        </Toggle>
      </div>
      <div className="ms-auto flex items-center gap-1 md:ms-0">
        <IconButton label={`${t`Undo`} (${mod} Z)`} disabled={!history.canUndo || readOnly} onClick={history.undo}>
          <Undo2Icon />
        </IconButton>
        <IconButton label={`${t`Redo`} (⇧ ${mod} Z)`} disabled={!history.canRedo || readOnly} onClick={history.redo}>
          <Redo2Icon />
        </IconButton>
        {!phone && (
          <>
            <Button variant="ghost" onClick={onChecks}>
              {count > 0 ? (
                <TriangleAlertIcon data-icon="inline-start" className="text-warn" />
              ) : (
                <CircleCheckIcon data-icon="inline-start" className="text-good" />
              )}
              <Trans>Checks</Trans>
              {count > 0 && <span className="tabular-nums">{count}</span>}
            </Button>
            <Button variant="outline" size="sm" onClick={onTest}>
              <SendIcon data-icon="inline-start" />
              <Trans>Send a test</Trans>
            </Button>
            {onSaveVersion && !readOnly && (
              <Button size="sm" onClick={onSaveVersion}>
                <Trans>Save version</Trans>
              </Button>
            )}
          </>
        )}
        <ActionMenu keys groups={[phone ? [test, checks] : [], actions, ...rest, [back]]} />
      </div>
    </header>
  )
}
