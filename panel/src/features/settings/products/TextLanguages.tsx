import { Trans, useLingui } from "@lingui/react/macro"
import { Trash2Icon } from "lucide-react"
import { useRef, useState } from "react"

import { IconButton } from "@/components/IconButton"
import { LanguagePicker } from "@/components/LanguagePicker"
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { GREETING_MAX, MAX_GREETING_LANGUAGES, type Greetings } from "@/features/settings/products/greetings"
import { useLanguageName } from "@/lib/format"

export function TextLanguages({
  id,
  title,
  hint,
  label,
  missing,
  texts,
  refused,
  detail,
  disabled,
  onChange,
}: {
  id: string
  title: React.ReactNode
  hint?: React.ReactNode
  label: string
  missing: React.ReactNode
  texts: Greetings
  refused?: string
  detail?: string
  disabled?: boolean
  onChange: (texts: Greetings) => void
}) {
  const { t } = useLingui()
  const language = useLanguageName()
  const list = useRef<HTMLFieldSetElement>(null)
  const [added, setAdded] = useState("")
  const [checked, setChecked] = useState<string[]>([])
  const shown = Object.keys(texts)
  if (disabled && shown.length === 0) return null
  const add = (tag: string) => {
    const lang = tag.toLowerCase()
    setAdded(lang)
    setChecked((x) => x.filter((l) => l !== lang))
    onChange({ ...texts, [lang]: "" })
  }
  const remove = (lang: string) => {
    onChange(Object.fromEntries(Object.entries(texts).filter(([l]) => l !== lang)))
    list.current?.focus()
  }
  return (
    <FieldSet
      ref={list}
      tabIndex={-1}
      className="gap-3 outline-none"
      onKeyDown={(e) => e.key === "Enter" && (e.ctrlKey || e.metaKey) && setChecked(shown)}
    >
      <FieldLegend variant="label">{title}</FieldLegend>
      {hint && <FieldDescription>{hint}</FieldDescription>}
      {shown.map((lang) => {
        const error = refused === lang ? detail : checked.includes(lang) && !texts[lang].trim() && missing
        return (
          <Field key={lang} data-invalid={!!error || undefined}>
            <FieldLabel htmlFor={`${id}-${lang}`}>{language(lang)}</FieldLabel>
            <div className="flex items-start gap-1">
              <Textarea
                id={`${id}-${lang}`}
                rows={2}
                dir="auto"
                autoFocus={lang === added}
                maxLength={GREETING_MAX}
                disabled={disabled}
                aria-label={`${label}: ${language(lang)}`}
                aria-invalid={!!error || undefined}
                value={texts[lang]}
                onBlur={() => setChecked((x) => (x.includes(lang) ? x : [...x, lang]))}
                onChange={(e) => onChange({ ...texts, [lang]: e.target.value })}
              />
              {!disabled && (
                <IconButton type="button" label={t`Remove ${language(lang)}`} onClick={() => remove(lang)}>
                  <Trash2Icon />
                </IconButton>
              )}
            </div>
            {error && <FieldError>{error}</FieldError>}
          </Field>
        )
      })}
      {!disabled &&
        (shown.length < MAX_GREETING_LANGUAGES ? (
          <div className="w-full max-w-64">
            <LanguagePicker key={shown.length} label={t`Add a language`} value="" exclude={shown} onChange={add} />
          </div>
        ) : (
          <FieldDescription>
            <Trans>At most 50 languages.</Trans>
          </FieldDescription>
        ))}
    </FieldSet>
  )
}
