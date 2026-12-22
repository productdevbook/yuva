import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SearchField } from "@/components/SearchField"
import { Button } from "@/components/ui/button"
import { Card, CardRow } from "@/components/SettingsCard"
import { CheckList } from "@/components/SettingsBlocks"

export type ListItem = { id: string; name: string; icon?: React.ReactNode; text?: React.ReactNode }

function Picker({
  label,
  choices,
  busy,
  onAdd,
  onCancel,
}: {
  label: string
  choices: ListItem[]
  busy: boolean
  onAdd: (ids: string[]) => void
  onCancel: () => void
}) {
  const { t } = useLingui()
  const [query, setQuery] = useState("")
  const [picked, setPicked] = useState<string[]>([])
  const q = query.trim().toLocaleLowerCase()
  const shown = choices.filter((c) => !q || c.name.toLocaleLowerCase().includes(q))
  return (
    <div
      className="flex flex-col gap-3 border-t bg-band/60 px-4 py-3 sm:px-[18px]"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation()
          onCancel()
        }
      }}
    >
      {choices.length > 6 && <SearchField label={t`Search`} value={query} onChange={setQuery} />}
      <div className="max-h-64 overflow-y-auto p-0.5">
        <CheckList
          id={`pick-${label}`}
          label={label}
          value={picked}
          onChange={setPicked}
          options={shown.map((c) => ({ value: c.id, title: c.name, hint: c.text }))}
        />
      </div>
      <div className="flex gap-2">
        <Button size="sm" disabled={picked.length === 0 || busy} onClick={() => onAdd(picked)}>
          <Trans>Add</Trans>
        </Button>
        <Button size="sm" variant="outline" onClick={onCancel}>
          <Trans>Cancel</Trans>
        </Button>
      </div>
    </div>
  )
}

export function ListCard({
  title,
  text,
  note,
  items,
  choices,
  addLabel,
  outside,
  editable,
  error,
  busy,
  adding,
  onAdding,
  onAdd,
  onRemove,
}: {
  title: React.ReactNode
  text: React.ReactNode
  note: React.ReactNode
  items: (ListItem & { end?: React.ReactNode })[]
  choices: ListItem[]
  addLabel: string
  outside?: React.ReactNode
  editable: boolean
  error: unknown
  busy: boolean
  adding: boolean
  onAdding: (on: boolean) => void
  onAdd: (ids: string[]) => void
  onRemove: (id: string) => void
}) {
  const { t } = useLingui()
  return (
    <Card
      title={title}
      text={text}
      rows={
        <div className="border-t">
          <div role="list" aria-label={typeof title === "string" ? title : addLabel}>
            {items.map((i) => {
              const name = i.name
              return (
                <CardRow
                  key={i.id}
                  icon={i.icon}
                  title={name}
                  text={i.text}
                  end={
                    <>
                      {i.end}
                      {editable && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          aria-label={t`Remove ${name}`}
                          onClick={() => onRemove(i.id)}
                        >
                          <Trans>Remove</Trans>
                        </Button>
                      )}
                    </>
                  }
                />
              )
            })}
          </div>
          {editable &&
            (adding ? (
              <Picker
                label={addLabel}
                choices={choices}
                busy={busy}
                onAdd={(ids) => onAdd(ids)}
                onCancel={() => onAdding(false)}
              />
            ) : (
              choices.length > 0 && (
                <CardRow
                  className={items.length === 0 ? "border-t-0" : undefined}
                  icon={
                    <span className="grid size-6 place-items-center rounded-full border border-dashed text-muted-foreground">
                      <PlusIcon className="size-3.5" />
                    </span>
                  }
                  end={outside && <span className="text-muted-foreground max-sm:hidden">{outside}</span>}
                >
                  <button
                    type="button"
                    className="self-start text-sm font-medium text-primary outline-none hover:underline focus-visible:underline"
                    onClick={() => onAdding(true)}
                  >
                    {addLabel}
                  </button>
                </CardRow>
              )
            ))}
          {!!error && (
            <div className="border-t px-4 py-3">
              <ErrorAlert error={error} />
            </div>
          )}
        </div>
      }
      foot={<p>{editable ? note : <Trans>Owners and admins change this setting.</Trans>}</p>}
    />
  )
}
