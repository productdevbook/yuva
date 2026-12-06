import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { LanguagePicker } from "@/components/LanguagePicker"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLegend, FieldSet } from "@/components/ui/field"
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "@/components/ui/input-group"
import { keyFor, MAX_CATEGORIES, NAME_MAX } from "@/features/settings/products/categories"
import { CategoryIconPicker } from "@/features/settings/products/CategoryIcon"
import { RowMenu } from "@/features/settings/RowMenu"
import type { InboxFeedbackCategory } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useLanguageName } from "@/lib/format"

export function FeedbackCategories({
  list,
  saved,
  locale,
  locked,
  onChange,
}: {
  list: InboxFeedbackCategory[]
  saved: InboxFeedbackCategory[]
  locale: string
  locked: boolean
  onChange: (list: InboxFeedbackCategory[]) => void
}) {
  const { t } = useLingui()
  const language = useLanguageName()
  const [confirm, dialog] = useConfirm()
  const [extra, setExtra] = useState<string[]>([])
  const shown = [...new Set([locale, ...list.flatMap((c) => Object.keys(c.names)), ...extra])]
  const isSaved = (c: InboxFeedbackCategory) => saved.some((s) => s.key === c.key)
  const nameIn = (c: InboxFeedbackCategory) => c.names[locale] || c.names.en || Object.values(c.names)[0] || c.key
  const patch = (i: number, p: Partial<InboxFeedbackCategory>) =>
    onChange(list.map((c, j) => (j === i ? { ...c, ...p } : c)))
  const rename = (i: number, lang: string, value: string) => {
    const c = list[i]
    const key =
      !isSaved(c) && lang === locale && value.trim()
        ? keyFor(value, new Set(list.filter((_, j) => j !== i).map((x) => x.key)))
        : c.key
    patch(i, { key, names: { ...c.names, [lang]: value } })
  }
  const move = (i: number, by: number) => {
    const next = [...list]
    const [item] = next.splice(i, 1)
    next.splice(i + by, 0, item)
    onChange(next)
  }
  const remove = (i: number) => {
    const drop = () => onChange(list.filter((_, j) => j !== i))
    if (!isSaved(list[i])) return drop()
    const name = nameIn(list[i])
    confirm({
      title: t`Remove ${name}?`,
      description: t`Feedback already sent as ${name} moves to Other when you save.`,
      confirm: t`Remove`,
      run: drop,
    })
  }
  const add = () => {
    const key = keyFor("category", new Set(list.map((c) => c.key)))
    const at = list.findIndex((c) => c.key === "other")
    const next = [...list]
    next.splice(at < 0 ? next.length : at, 0, { key, icon: "tag", names: { [locale]: "" } })
    onChange(next)
  }
  return (
    <FieldSet>
      <FieldLegend variant="label">
        <Trans>Feedback categories</Trans>
      </FieldLegend>
      <FieldDescription>
        <Trans>What people can pick when they send feedback from your apps and pages</Trans>
      </FieldDescription>
      {list.map((c, i) => (
        <div key={i} className="flex items-start gap-2">
          <CategoryIconPicker
            label={t`Icon`}
            value={c.icon}
            disabled={locked}
            onChange={(icon) => patch(i, { icon })}
          />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            {shown.map((lang) => {
              const missing = lang === locale && !c.names[lang]?.trim()
              return (
                <Field key={lang} data-invalid={missing || undefined}>
                  <InputGroup>
                    {shown.length > 1 && (
                      <InputGroupAddon>
                        <InputGroupText>{language(lang)}</InputGroupText>
                      </InputGroupAddon>
                    )}
                    <InputGroupInput
                      value={c.names[lang] ?? ""}
                      maxLength={NAME_MAX}
                      disabled={locked}
                      aria-label={`${language(lang)}: ${c.key}`}
                      aria-invalid={missing || undefined}
                      onChange={(e) => rename(i, lang, e.target.value)}
                    />
                  </InputGroup>
                </Field>
              )
            })}
          </div>
          {!locked && (
            <RowMenu
              name={nameIn(c)}
              actions={[
                { label: t`Move up`, disabled: i === 0, run: () => move(i, -1) },
                { label: t`Move down`, disabled: i === list.length - 1, run: () => move(i, 1) },
                { label: t`Remove`, disabled: c.key === "other", destructive: true, run: () => remove(i) },
              ]}
            />
          )}
        </div>
      ))}
      {!locked && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={list.length >= MAX_CATEGORIES} onClick={add}>
            <Trans>Add a category</Trans>
          </Button>
          <div className="w-64">
            <LanguagePicker
              key={shown.length}
              label={t`Add a language`}
              value=""
              exclude={shown}
              onChange={(lang) => setExtra((x) => [...x, lang])}
            />
          </div>
        </div>
      )}
      {dialog}
    </FieldSet>
  )
}
