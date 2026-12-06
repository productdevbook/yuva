import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { derivedDark, textOn } from "@/features/designs/colors"
import { ColorField, Contrast } from "@/features/designs/designer/ColorField"
import { useDesigner } from "@/features/designs/designer/context"
import { Part, PickField, SliderField, SwitchField } from "@/features/designs/designer/controls"
import type { DesignState } from "@/features/designs/designer/history"
import { LayoutNote } from "@/features/designs/designer/LayoutNote"
import { hasMessageBlock } from "@/features/designs/doc"
import { useFontNames } from "@/features/designs/text"
import { setTranslation } from "@/features/designs/versions"
import type { EmailFont, EmailTheme, EmailThemeColors } from "@/lib/api"
import { useLanguageName } from "@/lib/format"
import { useInboxes } from "@/lib/workspace"

type ColorKey = keyof EmailThemeColors

const FONT_KEYS: EmailFont[] = ["system", "humanist", "geometric", "serif", "mono"]
const WORKSPACE = "workspace"
const SAME = "same"

function Preheader({
  label,
  hint,
  value,
  placeholder,
  onChange,
}: {
  label: React.ReactNode
  hint: React.ReactNode
  value: string | undefined
  placeholder?: string
  onChange: (v: string | undefined) => void
}) {
  return (
    <Field>
      <FieldLabel htmlFor="design-preheader">{label}</FieldLabel>
      <Input
        id="design-preheader"
        value={value ?? ""}
        placeholder={placeholder}
        maxLength={300}
        onChange={(e) => onChange(e.target.value || undefined)}
      />
      <FieldDescription>{hint}</FieldDescription>
    </Field>
  )
}

function VersionSettings({ tag }: { tag: string }) {
  const { original, setDoc, readOnly } = useDesigner()
  const language = useLanguageName()(tag)
  return (
    <fieldset disabled={readOnly} className="min-w-0">
      <Part title={<Trans>Mail</Trans>}>
        <LayoutNote />
        <Preheader
          label={<Trans>Preview text ({language})</Trans>}
          hint={<Trans>Shown after the subject in most inboxes. Empty uses the base language’s.</Trans>}
          value={original.translations?.[tag]?.preheader}
          placeholder={original.preheader}
          onChange={(preheader) =>
            setDoc((doc) => setTranslation(doc, tag, (x) => ({ ...x, preheader })), `preheader:${tag}`)
          }
        />
      </Part>
    </fieldset>
  )
}

export function MailSettings({ state, onState }: { state: DesignState; onState: (s: DesignState) => void }) {
  const { t } = useLingui()
  const { doc, original, locale, readOnly, setDoc } = useDesigner()
  const inboxes = useInboxes().data ?? []
  const fonts = useFontNames()
  const { theme } = doc
  const dark = theme.dark ?? {}
  const derived = derivedDark(theme.colors)
  const [darkOpen, setDarkOpen] = useState(!!theme.dark)
  if (locale) return <VersionSettings tag={locale} />
  const hasMessage = hasMessageBlock(original)
  const setTheme = (patch: Partial<EmailTheme>, key?: string) =>
    setDoc((d) => ({ ...d, theme: { ...d.theme, ...patch } }), key && `theme:${key}`)
  const setDark = (key: ColorKey, v: string | undefined) => {
    const next = { ...dark, [key]: v }
    if (!v) delete next[key]
    setTheme({ dark: Object.keys(next).length ? next : undefined }, `dark.${key}`)
  }
  const colors: [key: ColorKey, label: string, readable?: boolean][] = [
    ["page", t`Page background`],
    ["card", t`Content background`],
    ["text", t`Text`, true],
    ["muted", t`Secondary text`, true],
    ["link", t`Links`, true],
    ["accent", t`Buttons`],
    ["border", t`Lines`],
  ]
  const fontOptions = FONT_KEYS.map((f): [string, string] => [f, fonts[f]])
  return (
    <fieldset disabled={readOnly} className="min-w-0">
      <Part title={<Trans>Mail</Trans>}>
        <PickField
          label={<Trans>Inbox</Trans>}
          hint={<Trans>Its sender details fill the required footer.</Trans>}
          value={state.inbox_id ?? WORKSPACE}
          options={[[WORKSPACE, t`Whole workspace`], ...inboxes.map((i): [string, string] => [i.id, i.name])]}
          onChange={(v) => onState({ ...state, inbox_id: v === WORKSPACE ? undefined : v })}
        />
        <Preheader
          label={<Trans>Preview text</Trans>}
          hint={<Trans>Shown after the subject in most inboxes. A broadcast can set its own.</Trans>}
          value={doc.preheader}
          onChange={(preheader) => setDoc((d) => ({ ...d, preheader }), "preheader")}
        />
        <SwitchField
          label={<Trans>Offer in conversations</Trans>}
          hint={
            hasMessage ? (
              <Trans>Members who see this inbox can send replies and new mail in this design.</Trans>
            ) : (
              <Trans>Add a message block first: it marks where the text a member writes goes.</Trans>
            )
          }
          checked={!!state.for_conversations && hasMessage}
          disabled={!hasMessage && !state.for_conversations}
          onChange={(v) => onState({ ...state, for_conversations: v })}
        />
      </Part>
      <Part title={<Trans>Colours</Trans>}>
        {colors.map(([key, label, readable]) => (
          <ColorField
            key={key}
            label={label}
            value={theme.colors[key]}
            on={readable ? theme.colors.card : undefined}
            onChange={(v) => v && setTheme({ colors: { ...theme.colors, [key]: v } }, `color.${key}`)}
          />
        ))}
        <p className="flex items-center gap-2 text-sm">
          <Trans>Button text</Trans>
          <Contrast fg={textOn(theme.colors.accent)} bg={theme.colors.accent} />
        </p>
      </Part>
      <Part title={<Trans>Dark mode</Trans>}>
        <p className="text-sm text-muted-foreground">
          <Trans>
            Mail apps in dark mode get darker colours made from yours, with text kept easy to read. Set any of them
            yourself.
          </Trans>
        </p>
        {darkOpen ? (
          <>
            {colors.map(([key, label, readable]) => (
              <ColorField
                key={key}
                label={label}
                value={dark[key]}
                fallback={derived[key]}
                clearable
                on={readable ? (dark.card ?? derived.card) : undefined}
                onChange={(v) => setDark(key, v)}
              />
            ))}
            {theme.dark && (
              <Button variant="outline" size="sm" onClick={() => setTheme({ dark: undefined })}>
                <Trans>Make them all from the light colours</Trans>
              </Button>
            )}
          </>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setDarkOpen(true)}>
            <Trans>Show dark colours</Trans>
          </Button>
        )}
      </Part>
      <Part title={<Trans>Type</Trans>}>
        <PickField
          label={<Trans>Text font</Trans>}
          hint={<Trans>Fonts already on people’s devices; mails load no web fonts.</Trans>}
          value={theme.font}
          options={fontOptions as [EmailFont, string][]}
          onChange={(font) => setTheme({ font })}
        />
        <PickField<string>
          label={<Trans>Heading font</Trans>}
          value={theme.heading_font ?? SAME}
          options={[[SAME, t`Same as the text`], ...fontOptions]}
          onChange={(v) => setTheme({ heading_font: v === SAME ? undefined : (v as EmailFont) })}
        />
      </Part>
      <Part title={<Trans>Shape</Trans>}>
        <SliderField
          label={t`Width`}
          value={theme.width}
          min={480}
          max={720}
          step={10}
          onChange={(width) => setTheme({ width }, "width")}
        />
        <SliderField
          label={t`Corner radius`}
          value={theme.radius ?? 0}
          min={0}
          max={24}
          onChange={(radius) => setTheme({ radius }, "radius")}
        />
        <PickField
          label={<Trans>Direction</Trans>}
          hint={<Trans>Right to left for Arabic, Hebrew and Persian.</Trans>}
          value={theme.direction ?? "auto"}
          options={[
            ["auto", t`Automatic`],
            ["ltr", t`Left to right`],
            ["rtl", t`Right to left`],
          ]}
          onChange={(direction) => setTheme({ direction })}
        />
      </Part>
    </fieldset>
  )
}
