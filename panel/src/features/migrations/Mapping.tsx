import { useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"

import { IconButton } from "@/components/IconButton"
import { PickSelect } from "@/components/PickSelect"

export type Row = {
  id: string
  name: string
  text?: React.ReactNode
  label: string
  value: string
  options: [value: string, label: string][]
  onChange: (value: string) => void
  onRemove?: () => void
}

export function Mapping({ rows, disabled }: { rows: Row[]; disabled: boolean }) {
  const { t } = useLingui()
  return (
    <ul className="text-sm">
      {rows.map((r) => {
        const name = r.name
        return (
          <li key={r.id} className="flex flex-wrap items-center gap-3 border-b py-2.5 last:border-b-0">
            <span className="flex min-w-0 flex-1 basis-40 flex-col">
              <span className="truncate font-medium">{r.name}</span>
              {r.text && <span className="truncate text-muted-foreground">{r.text}</span>}
            </span>
            <span className="w-52">
              <PickSelect
                label={r.label}
                value={r.value}
                options={r.options}
                disabled={disabled}
                onChange={r.onChange}
              />
            </span>
            {r.onRemove && (
              <IconButton type="button" label={t`Remove ${name}`} disabled={disabled} onClick={r.onRemove}>
                <XIcon />
              </IconButton>
            )}
          </li>
        )
      })}
    </ul>
  )
}
