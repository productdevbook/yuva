import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import { localeCodes } from "@/localeList"
import { canonicalTag, languageName, useLanguageName } from "@/lib/format"
import { foldText } from "@/lib/highlight"

export function LanguagePicker({
  id,
  label,
  value,
  exclude = [],
  onChange,
}: {
  id?: string
  label: string
  value: string
  exclude?: string[]
  onChange: (tag: string) => void
}) {
  const { t, i18n } = useLingui()
  const name = useLanguageName()
  const [typed, setTyped] = useState("")
  const custom = canonicalTag(typed)
  const same = (a: string) => (b: string) => a.toLowerCase() === b.toLowerCase()
  const tags = [...new Set([...localeCodes, ...(custom ? [custom] : []), ...(value ? [value] : [])])]
    .filter((tag) => !exclude.some(same(tag)))
    .toSorted((a, b) => name(a).localeCompare(name(b), i18n.locale))
  return (
    <Combobox
      items={tags}
      value={value || null}
      onValueChange={(tag) => tag && onChange(tag)}
      onInputValueChange={setTyped}
      itemToStringLabel={name}
      filter={(tag, query) => {
        const q = foldText(query.trim())
        return [name(tag), languageName(tag, tag), tag].some((x) => foldText(x).includes(q))
      }}
    >
      <ComboboxInput id={id} aria-label={label} placeholder={t`Search languages or type a tag`} />
      <ComboboxContent>
        <ComboboxEmpty>
          <Trans>No language matches</Trans>
        </ComboboxEmpty>
        <ComboboxList>
          {(tag: string) => (
            <ComboboxItem key={tag} value={tag}>
              {name(tag)}
              <span className="text-muted-foreground">{tag}</span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
