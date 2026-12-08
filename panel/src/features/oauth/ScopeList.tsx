import { Plural, Trans } from "@lingui/react/macro"
import { ChevronRightIcon } from "lucide-react"

import { Checkbox } from "@/components/ui/checkbox"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Field, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { useApiText } from "@/features/settings/connections/apiText"
import type { ApiKeyScope } from "@/lib/api"

function isRead(s: ApiKeyScope) {
  return s.endsWith(":read")
}

function Boxes({
  scopes,
  value,
  onChange,
}: {
  scopes: ApiKeyScope[]
  value: ApiKeyScope[]
  onChange: (value: ApiKeyScope[]) => void
}) {
  const text = useApiText()
  const group = (title: React.ReactNode, list: ApiKeyScope[]) =>
    list.length > 0 && (
      <div className="flex flex-col gap-2">
        <span className="text-xs text-muted-foreground">{title}</span>
        {list.map((s) => (
          <Field key={s} orientation="horizontal">
            <Checkbox
              id={`consent-${s}`}
              checked={value.includes(s)}
              onCheckedChange={(on) => onChange(on === true ? [...value, s] : value.filter((x) => x !== s))}
            />
            <FieldLabel htmlFor={`consent-${s}`} className="font-normal">
              {text.scope[s]}
            </FieldLabel>
          </Field>
        ))}
      </div>
    )
  return (
    <>
      {group(<Trans>See</Trans>, scopes.filter(isRead))}
      {group(
        <Trans>Change</Trans>,
        scopes.filter((s) => !isRead(s))
      )}
    </>
  )
}

export function ScopeList({
  asked,
  more,
  value,
  unavailable,
  onChange,
}: {
  asked: ApiKeyScope[]
  more: ApiKeyScope[]
  value: ApiKeyScope[]
  unavailable: string
  onChange: (value: ApiKeyScope[]) => void
}) {
  const n = more.length
  return (
    <FieldSet className="gap-3">
      <FieldLegend variant="label">
        <Trans>Allowed</Trans>
      </FieldLegend>
      <Boxes scopes={asked} value={value} onChange={onChange} />
      {n > 0 && (
        <Collapsible className="flex flex-col gap-3">
          <CollapsibleTrigger className="group flex items-center gap-1.5 self-start rounded-sm text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <ChevronRightIcon className="size-4 transition-transform group-data-panel-open:rotate-90 rtl:rotate-180 rtl:group-data-panel-open:rotate-90" />
            <Plural
              value={n}
              one="# more permission it did not ask for"
              other="# more permissions it did not ask for"
            />
          </CollapsibleTrigger>
          <CollapsibleContent className="flex flex-col gap-3">
            <Boxes scopes={more} value={value} onChange={onChange} />
          </CollapsibleContent>
        </Collapsible>
      )}
      {value.length === 0 && (
        <FieldError>
          <Trans>Pick at least one.</Trans>
        </FieldError>
      )}
      {unavailable && (
        <p className="text-sm text-muted-foreground">
          <Trans>It also asked for access your role here cannot give:</Trans> {unavailable}
        </p>
      )}
    </FieldSet>
  )
}
