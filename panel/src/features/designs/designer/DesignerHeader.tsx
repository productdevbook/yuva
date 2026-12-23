import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronRightIcon, MonitorIcon, MoonIcon, PencilIcon, SmartphoneIcon } from "lucide-react"
import { Link, useRouter } from "@hamur/adapter-react"

import { Seg } from "@/components/Seg"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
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
    ["edit", t`Edit`, <PencilIcon key="i" size={16} />],
    ["desktop", t`Desktop`, <MonitorIcon key="i" size={16} />],
    ["phone", t`Phone`, <SmartphoneIcon key="i" size={16} />],
  ]
  const count = issues.length
  const tools: PageAction[] = [
    {
      id: "design-undo",
      label: `${t`Undo`} (${mod} Z)`,
      quiet: true,
      run: () => history.canUndo && !readOnly && history.undo(),
    },
    {
      id: "design-redo",
      label: `${t`Redo`} (⇧ ${mod} Z)`,
      quiet: true,
      run: () => history.canRedo && !readOnly && history.redo(),
    },
    { ...checks, label: count > 0 ? `${t`Checks`} (${count})` : t`Checks` },
    ...(phone ? [test] : []),
  ]
  return (
    <div className="y-dzh">
      <div className="y-col y-grow min-w-40">
        <nav aria-label={t`Breadcrumb`} className="y-crumb y-s13 m-0! flex min-w-0 items-center gap-1">
          <Link to={`/broadcasts/designs${search}`} className="shrink-0">
            <Trans>Designs</Trans>
          </Link>
          <ChevronRightIcon aria-hidden className="size-3.5 shrink-0 rtl:rotate-180" />
          <Input
            aria-label={t`Design name`}
            className="h-6 min-w-0 flex-1 border-transparent px-1 text-[13px] font-medium text-ink shadow-none hover:border-input"
            value={name}
            maxLength={200}
            readOnly={readOnly}
            onChange={(e) => onName(e.target.value)}
            onBlur={onNameDone}
          />
        </nav>
        <span className="y-s12 y-q">
          <SaveState status={status} onRetry={onRetry} onChecks={onChecks} />
        </span>
      </div>
      <Seg
        label={t`View`}
        value={mode}
        options={modes.map(([value, label, icon]) => [
          value,
          <span key={value} className="flex items-center" title={label}>
            {icon}
            <span className="y-vh">{label}</span>
          </span>,
        ])}
        onChange={onMode}
      />
      <Button variant="outline" size="sm" aria-pressed={dark} onClick={onDark}>
        <MoonIcon data-icon="inline-start" />
        <Trans>Dark</Trans>
      </Button>
      {!phone && (
        <Button variant="outline" size="sm" onClick={onTest}>
          <Trans>Send a test</Trans>
        </Button>
      )}
      {onSaveVersion && !readOnly && (
        <Button size="sm" onClick={onSaveVersion}>
          <Trans>Save version</Trans>
        </Button>
      )}
      <ActionMenu keys groups={[tools, actions, ...rest, [back]]} />
    </div>
  )
}
