import { Trans, useLingui } from "@lingui/react/macro"

import { LanguagePicker } from "@/components/LanguagePicker"
import { RemovableChip } from "@/components/RemovableChip"
import { Badge } from "@/components/ui/badge"
import { useLanguageName } from "@/lib/format"

export function Languages({
  id,
  value,
  main,
  onChange,
}: {
  id: string
  value: string[]
  main: string
  onChange: (value: string[]) => void
}) {
  const { t } = useLingui()
  const language = useLanguageName()
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {value.map((l) => {
          const name = language(l)
          return l === main ? (
            <Badge key={l} variant="outline" className="h-6">
              {name} · <Trans>Main</Trans>
            </Badge>
          ) : (
            <RemovableChip key={l} label={t`Remove ${name}`} onRemove={() => onChange(value.filter((x) => x !== l))}>
              {name}
            </RemovableChip>
          )
        })}
      </div>
      <LanguagePicker
        key={value.length}
        id={id}
        label={t`Add a language`}
        value=""
        exclude={value}
        onChange={(l) => onChange([...value, l])}
      />
    </div>
  )
}
