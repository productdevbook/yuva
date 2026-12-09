import { Trans } from "@lingui/react/macro"
import { MessageSquareIcon, PlusIcon } from "lucide-react"

import { CardPreview } from "@/components/SettingsCard"
import type { CustomField, CustomFieldType } from "@/lib/api"
import { cn } from "@/lib/utils"

type Shown = { id: string; name: string; type: CustomFieldType; mine: boolean }

function overlaps(a: string[], b: string[]) {
  return a.length === 0 || b.length === 0 || a.some((id) => b.includes(id))
}

export function FieldPreview({
  fields,
  field,
}: {
  fields: CustomField[]
  field: { id?: string; name: string; type: CustomFieldType; inboxIds: string[] }
}) {
  const shown: Shown[] = fields
    .filter((f) => f.id !== field.id && overlaps(f.inbox_ids, field.inboxIds))
    .map((f) => ({ id: f.id, name: f.name, type: f.type, mine: false }))
  shown.push({ id: field.id ?? "new", name: field.name.trim(), type: field.type, mine: true })
  return (
    <CardPreview icon={<MessageSquareIcon />} label={<Trans>How it looks in the conversation's side panel</Trans>}>
      <div className="grid gap-4 md:grid-cols-[minmax(0,15rem)_1fr]">
        <div className="flex flex-col gap-2 rounded-lg border bg-card p-3 text-[13px]">
          <span className="font-medium">
            <Trans>This conversation</Trans>
          </span>
          {shown
            .filter((f) => f.type === "checkbox")
            .map((f) => (
              <span key={f.id} className={cn("flex items-center gap-2", f.mine && "text-primary")}>
                <span aria-hidden className="size-3.5 rounded-sm border" />
                {f.name || <Trans>New field</Trans>}
              </span>
            ))}
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {shown
              .filter((f) => f.type !== "checkbox")
              .map((f) => (
                <span
                  key={f.id}
                  className={cn("flex items-center gap-1", f.mine ? "text-primary" : "text-muted-foreground")}
                >
                  <PlusIcon aria-hidden className="size-3" />
                  {f.name || <Trans>New field</Trans>}
                </span>
              ))}
          </div>
        </div>
        <div className="flex flex-col gap-2 text-[13px] text-muted-foreground">
          <p>
            <Trans>Filled fields show their value; the agent changes it in place.</Trans>
          </p>
          <p>
            <Trans>Empty fields are added with +. Only the fields of the conversation's inbox are offered.</Trans>
          </p>
          <p>
            <Trans>Checkboxes always show.</Trans>
          </p>
        </div>
      </div>
    </CardPreview>
  )
}
