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
import { languageName, useLanguageName } from "@/lib/format"
import { foldText } from "@/lib/highlight"
import { languageOptions } from "@/lib/languageOptions"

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
  const searching = typed.trim() !== "" && !(value && typed === name(value))
  return (
    <Combobox
      autoHighlight
      items={languageOptions(typed, value, exclude, i18n.locale)}
      value={value || null}
      onValueChange={(tag) => tag && onChange(tag)}
      onInputValueChange={setTyped}
      itemToStringLabel={name}
      filter={(tag, query) => {
        const q = foldText(query.trim())
        return [name(tag), languageName(tag, tag), tag].some((x) => foldText(x).includes(q))
      }}
    >
      <ComboboxInput
        id={id}
        aria-label={label}
        placeholder={t`Search languages or type a tag`}
        onKeyDown={(e) => e.key === "Enter" && !e.ctrlKey && !e.metaKey && searching && e.preventDefault()}
      />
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
