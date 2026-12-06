import { Trans, useLingui } from "@lingui/react/macro"

import { LinkButton } from "@/components/LinkButton"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import { MAX_LISTS } from "@/features/broadcasts/audience"
import { useLists } from "@/features/broadcasts/listQueries"
import { useNumber } from "@/features/broadcasts/numbers"
import { useScoped } from "@/features/broadcasts/useScoped"

export function ListChecks({
  inboxId,
  value,
  disabled,
  hint,
  onChange,
}: {
  inboxId: string
  value: string[]
  disabled?: boolean
  hint: React.ReactNode
  onChange: (ids: string[]) => void
}) {
  const { t } = useLingui()
  const at = useScoped()
  const num = useNumber()
  const lists = useLists(inboxId, false)
  const items = lists.data?.pages.flatMap((p) => p.items) ?? []
  if (lists.isPending) return <Skeleton className="h-20 w-full" />
  if (items.length === 0)
    return (
      <Alert>
        <AlertDescription>
          <Trans>This inbox has no mailing list yet. A broadcast goes only to people who subscribed to a list.</Trans>
        </AlertDescription>
        <AlertAction>
          <LinkButton variant="outline" size="sm" to={at("/broadcasts/lists")}>
            <Trans>Go to the lists</Trans>
          </LinkButton>
        </AlertAction>
      </Alert>
    )
  return (
    <FieldSet>
      <FieldLegend variant="label">
        <Trans>Lists</Trans>
      </FieldLegend>
      <FieldDescription>{hint}</FieldDescription>
      <div className="flex max-h-72 flex-col gap-2.5 overflow-y-auto">
        {items.map((l) => {
          const place = value.indexOf(l.id) + 1
          const subscribed = num(l.counts.subscribed)
          return (
            <Field key={l.id} orientation="horizontal">
              <Checkbox
                id={`list-${l.id}`}
                checked={place > 0}
                disabled={disabled || (place === 0 && value.length >= MAX_LISTS)}
                onCheckedChange={(on) => onChange(on ? [...value, l.id] : value.filter((id) => id !== l.id))}
              />
              <FieldLabel htmlFor={`list-${l.id}`} className="min-w-0 flex-1 font-normal">
                <span className="truncate">{l.name}</span>
                {place > 0 && value.length > 1 && <span className="text-muted-foreground tabular-nums">{place}</span>}
                <span className="ms-auto text-muted-foreground tabular-nums">{t`${subscribed} subscribed`}</span>
              </FieldLabel>
            </Field>
          )
        })}
      </div>
    </FieldSet>
  )
}
