import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowDownIcon, ArrowUpIcon, CircleAlertIcon, CopyIcon, Trash2Icon, TriangleAlertIcon } from "lucide-react"

import { Choices } from "@/components/Choices"
import { IconButton } from "@/components/IconButton"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { BlockFields } from "@/features/designs/designer/BlockFields"
import { ColorField } from "@/features/designs/designer/ColorField"
import { useDesigner } from "@/features/designs/designer/context"
import { NumberField, Part, PickField } from "@/features/designs/designer/controls"
import { BlockIcon } from "@/features/designs/designer/icons"
import { LayoutNote } from "@/features/designs/designer/LayoutNote"
import { TranslationFields } from "@/features/designs/designer/TranslationFields"
import type { Block } from "@/features/designs/doc"
import { isWarning, useBlockNames, useIssueText } from "@/features/designs/text"
import { keyLabel, mod, alt } from "@/lib/shortcuts"

function Issues({ id }: { id: string }) {
  const text = useIssueText()
  const issues = useDesigner().issues.get(id) ?? []
  if (issues.length === 0) return null
  return (
    <ul className="flex flex-col gap-2 px-4 pb-4 text-sm">
      {issues.map((i, n) => (
        <li key={n} className="flex gap-2">
          {isWarning(i) ? (
            <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warn" />
          ) : (
            <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-late" />
          )}
          {text(i)}
        </li>
      ))}
    </ul>
  )
}

function Layout({ block }: { block: Block }) {
  const { t } = useLingui()
  const { update } = useDesigner()
  const p = block.padding
  const aligned = !["spacer", "section", "columns", "message"].includes(block.type)
  return (
    <Part title={<Trans>Layout</Trans>}>
      <div className="grid grid-cols-4 gap-2">
        {[t`Top`, t`Right`, t`Bottom`, t`Left`].map((label, i) => (
          <NumberField
            key={label}
            label={label}
            value={p?.[i]}
            min={0}
            max={64}
            onChange={(v) =>
              update(
                block.id,
                { padding: (p ?? [0, 0, 0, 0]).map((x, j) => (j === i ? v : x)) as Block["padding"] },
                "padding"
              )
            }
          />
        ))}
      </div>
      {p && (
        <Button variant="outline" size="sm" onClick={() => update(block.id, { padding: undefined })}>
          <Trans>Default spacing</Trans>
        </Button>
      )}
      {aligned && (
        <Field>
          <FieldLabel>
            <Trans>Alignment</Trans>
          </FieldLabel>
          <Choices
            size="sm"
            label={t`Alignment`}
            value={block.align ?? "auto"}
            options={[
              ["auto", t`Default`],
              ["left", t`Start`],
              ["center", t`Centre`],
              ["right", t`End`],
            ]}
            onChange={(v) => update(block.id, { align: v === "auto" ? undefined : v })}
          />
        </Field>
      )}
      <ColorField
        label={<Trans>Background</Trans>}
        value={block.background}
        clearable
        onChange={(v) => update(block.id, { background: v }, "background")}
      />
      <PickField
        label={<Trans>Show on</Trans>}
        hint={<Trans>Some mail apps show every block anyway.</Trans>}
        value={block.hide ?? "none"}
        options={[
          ["none", t`Everywhere`],
          ["mobile", t`Wide screens`],
          ["desktop", t`Phones`],
        ]}
        onChange={(v) => update(block.id, { hide: v === "none" ? undefined : v })}
      />
    </Part>
  )
}

export function BlockSettings({ block }: { block: Block }) {
  const { t } = useLingui()
  const d = useDesigner()
  const names = useBlockNames()
  const tool = (label: string, keys: string, icon: React.ReactNode, run: (id: string) => void) => (
    <IconButton label={`${label} (${keys})`} onClick={() => run(block.id)}>
      {icon}
    </IconButton>
  )
  return (
    <div className="flex flex-col">
      <header className="flex h-12 shrink-0 items-center gap-1 px-4">
        <BlockIcon type={block.type} />
        <h2 className="ms-1 me-auto truncate font-semibold">{names[block.type]}</h2>
        {!d.locked && (
          <>
            {tool(t`Move up`, `${alt} ↑`, <ArrowUpIcon />, (id) => d.nudge(id, -1))}
            {tool(t`Move down`, `${alt} ↓`, <ArrowDownIcon />, (id) => d.nudge(id, 1))}
            {tool(t`Duplicate`, `${mod} D`, <CopyIcon />, d.duplicate)}
            {tool(t`Delete block`, keyLabel("Delete")[0], <Trash2Icon />, d.remove)}
          </>
        )}
      </header>
      <Issues id={block.id} />
      {d.locale ? (
        <>
          <div className="px-4 pb-4">
            <LayoutNote />
          </div>
          <TranslationFields block={block} />
        </>
      ) : (
        <fieldset disabled={d.readOnly} className="min-w-0 border-t">
          <BlockFields block={block} />
          <Layout block={block} />
        </fieldset>
      )}
    </div>
  )
}
