import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { LanguagePicker } from "@/components/LanguagePicker"
import { PickSelect } from "@/components/PickSelect"
import { SaveForm } from "@/components/SaveForm"
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { usePublicError } from "@/features/public/errors"
import { Languages } from "@/features/public/Languages"
import { validSlug } from "@/features/public/slug"
import { Note } from "@/features/settings/Note"
import { useLanguageName } from "@/lib/format"
import { toast } from "@/lib/toast"

type Value = string | number | boolean | string[] | null | undefined

export type SettingsField<P> = {
  key: keyof P & string
  label: React.ReactNode
  hint?: React.ReactNode
  warning?: React.ReactNode
  refused?: string
} & (
  | { kind: "text" | "area" | "link" | "support" | "color" | "slug" | "language" | "languages" | "main" | "switch" }
  | { kind: "number"; min: number; max: number }
  | { kind: "select"; options: [value: string, label: string][]; required?: boolean }
)

const NONE = "none"
const COLOR = /^#[0-9a-fA-F]{6}$/
const OPTIONAL = ["link", "support", "color", "select"]
const PLACEHOLDER: Record<string, string> = { link: "https://", support: "https://", color: "#2563eb" }

function clean(kind: string, value: Value): Value {
  if (kind === "number") return Number(value)
  if (typeof value === "string") return value.trim() || (OPTIONAL.includes(kind) ? null : "")
  return value ?? null
}

export function SettingsForm<P extends { id: string }, B extends object>({
  page,
  fields,
  save,
}: {
  page: P
  fields: SettingsField<P>[]
  save: {
    mutate: (body: B, options: { onSuccess: () => void }) => void
    isPending: boolean
    error: unknown
  }
}) {
  const { t } = useLingui()
  const errorText = usePublicError()
  const language = useLanguageName()
  const [edits, setEdits] = useState<Record<string, Value>>({})
  const valueOf = (key: string) => (key in edits ? edits[key] : (page as Record<string, unknown>)[key]) as Value
  const set = (patch: Record<string, Value>) => setEdits((old) => ({ ...old, ...patch }))
  const body = Object.fromEntries(
    fields.flatMap((f) => {
      const next = clean(f.kind, valueOf(f.key))
      const now = clean(f.kind, page[f.key] as Value)
      return JSON.stringify(next) === JSON.stringify(now) ? [] : [[f.key, next]]
    })
  )
  const problem = (f: SettingsField<P>) => {
    const value = String(valueOf(f.key) ?? "").trim()
    if (f.key === "name" && !value) return t`Give the page a name.`
    if (f.kind === "slug" && !validSlug(value)) return t`Use 3 to 48 letters, numbers and inner hyphens.`
    if (f.kind === "color" && value && !COLOR.test(value)) return t`Use a colour like #2563eb.`
    if (f.kind === "link" && value && !/^https?:\/\/./.test(value)) return t`Enter an address like https://example.com.`
    if (f.kind === "number") {
      const { min, max } = f
      const n = Number(value)
      if (!Number.isInteger(n) || n < min || n > max) return t`Use a whole number from ${min} to ${max}.`
    }
    return undefined
  }
  const languagesKey = fields.find((f) => f.kind === "languages")?.key ?? ""
  const mainKey = fields.find((f) => f.kind === "main")?.key ?? ""
  const languages = (valueOf(languagesKey) as string[] | undefined) ?? []

  const control = (f: SettingsField<P>, id: string, invalid: boolean) => {
    const value = valueOf(f.key)
    const text = String(value ?? "")
    if (f.kind === "area")
      return <Textarea id={id} value={text} maxLength={1000} onChange={(e) => set({ [f.key]: e.target.value })} />
    if (f.kind === "language")
      return <LanguagePicker id={id} label={t`Language`} value={text} onChange={(v) => set({ [f.key]: v })} />
    if (f.kind === "languages")
      return (
        <Languages
          id={id}
          value={languages}
          main={String(valueOf(mainKey))}
          onChange={(next) => set({ [f.key]: next })}
        />
      )
    if (f.kind === "main")
      return (
        <PickSelect
          id={id}
          value={text}
          options={languages.map((l) => [l, language(l)])}
          onChange={(v) => set({ [f.key]: v })}
        />
      )
    if (f.kind === "select")
      return (
        <PickSelect
          id={id}
          value={text || (f.required ? "" : NONE)}
          options={f.required ? f.options : [[NONE, t`None`], ...f.options]}
          onChange={(v) => set({ [f.key]: v === NONE ? "" : v })}
        />
      )
    return (
      <span className="flex items-center gap-2">
        {f.kind === "color" && (
          <input
            type="color"
            aria-label={t`Pick a colour`}
            className="size-8 shrink-0 rounded-lg border"
            value={COLOR.test(text) ? text : "#2563eb"}
            onChange={(e) => set({ [f.key]: e.target.value })}
          />
        )}
        <Input
          id={id}
          type={f.kind === "number" ? "number" : "text"}
          value={text}
          dir={f.kind === "text" ? "auto" : "ltr"}
          maxLength={f.kind === "slug" ? 48 : f.kind === "text" ? 100 : 2000}
          spellCheck={f.kind === "text"}
          autoCapitalize={f.kind === "text" ? undefined : "none"}
          placeholder={PLACEHOLDER[f.kind]}
          aria-invalid={invalid || undefined}
          onChange={(e) => set({ [f.key]: f.kind === "slug" ? e.target.value.toLowerCase() : e.target.value })}
        />
      </span>
    )
  }

  return (
    <SaveForm
      changed={Object.keys(body).length > 0}
      ready={!fields.some(problem)}
      saving={save.isPending}
      error={fields.some((f) => f.refused) ? undefined : errorText(save.error)}
      onSave={() =>
        save.mutate(body as B, {
          onSuccess: () => {
            setEdits({})
            toast(t`Saved`)
          },
        })
      }
    >
      {fields.map((f) => {
        const id = `page-${f.key}`
        const wrong = problem(f) ?? f.refused
        if (f.kind === "switch")
          return (
            <Field key={f.key} orientation="horizontal">
              <FieldContent>
                <FieldLabel htmlFor={id}>{f.label}</FieldLabel>
                {f.hint && <FieldDescription>{f.hint}</FieldDescription>}
              </FieldContent>
              <Switch id={id} checked={!!valueOf(f.key)} onCheckedChange={(on) => set({ [f.key]: on })} />
            </Field>
          )
        return (
          <Field key={f.key} data-invalid={!!wrong || undefined}>
            <FieldLabel htmlFor={id}>{f.label}</FieldLabel>
            {control(f, id, !!wrong)}
            {f.warning && !(f.key in body) && <Note>{f.warning}</Note>}
            {wrong ? <FieldError>{wrong}</FieldError> : f.hint && <FieldDescription>{f.hint}</FieldDescription>}
          </Field>
        )
      })}
    </SaveForm>
  )
}

export function useCommonFields() {
  return {
    name: { key: "name", kind: "text", label: <Trans>Name</Trans> },
    description: {
      key: "description",
      kind: "area",
      label: <Trans>Description</Trans>,
      hint: <Trans>Shown under the name on the public page.</Trans>,
    },
    slug: {
      key: "slug",
      kind: "slug",
      label: <Trans>Address</Trans>,
      hint: <Trans>The old address keeps redirecting if you change it.</Trans>,
    },
    locales: { key: "locales", kind: "languages", label: <Trans>Languages</Trans> },
    main: {
      key: "default_locale",
      kind: "main",
      label: <Trans>Main language</Trans>,
      hint: <Trans>Shown when there is no text in the visitor’s language.</Trans>,
    },
    agents: {
      key: "agents_may_publish",
      kind: "switch",
      label: <Trans>Agents may publish</Trans>,
      hint: <Trans>Off, agents submit drafts and owners and admins publish them.</Trans>,
    },
  } as const
}
