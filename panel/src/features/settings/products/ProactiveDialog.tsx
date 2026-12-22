import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { PanelDialog } from "@/components/PanelDialog"
import { CheckLine } from "@/components/SettingsBlocks"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { FieldGroup } from "@/components/ui/field"
import { LinkForm } from "@/features/linking/LinkForm"
import { AreaField, TextField } from "@/features/settings/inputs"
import { useSaveProactive } from "@/features/settings/products/channelQueries"
import {
  delayValid,
  MAX_DELAY,
  MAX_PAGES,
  pagesOf,
  PROACTIVE_NAME_MAX,
  PROACTIVE_TEXT_MAX,
  proactiveChanges,
  proactiveErrorField,
  proactiveForm,
  proactiveInput,
  proactiveValid,
  type ProactiveForm,
} from "@/features/settings/products/proactiveForm"
import { TextLanguages } from "@/features/settings/products/TextLanguages"
import { ApiError, type ProactiveMessage } from "@/lib/api"
import { useUnsaved } from "@/lib/unsaved"

export function ProactiveFields({
  f,
  set,
  refused = null,
  detail,
  disabled,
}: {
  f: ProactiveForm
  set: (p: Partial<ProactiveForm>) => void
  refused?: string | null
  detail?: string
  disabled?: boolean
}) {
  const { t, i18n } = useLingui()
  const { pages, bad } = pagesOf(f.pages)
  const wrong = bad.join(", ")
  const other = f.text.trim()
  const min = 0
  const max = new Intl.NumberFormat(i18n.locale).format(MAX_DELAY)
  const own = (field: string) => refused === field && detail
  return (
    <>
      <TextField
        id="proactive-name"
        label={<Trans>Name</Trans>}
        hint={<Trans>Only your team sees this name.</Trans>}
        error={own("name")}
        dir="auto"
        maxLength={PROACTIVE_NAME_MAX}
        disabled={disabled}
        value={f.name}
        onChange={(name) => set({ name })}
      />
      <AreaField
        id="proactive-text"
        label={<Trans>Message</Trans>}
        error={own("text")}
        rows={2}
        dir="auto"
        maxLength={PROACTIVE_TEXT_MAX}
        disabled={disabled}
        value={f.text}
        onChange={(text) => set({ text })}
      />
      <TextLanguages
        id="proactive-text"
        title={<Trans>Message by language</Trans>}
        hint={other && <Trans>People whose language is not listed here see this text: {other}.</Trans>}
        label={t`Message`}
        missing={<Trans>Write a text or remove this language.</Trans>}
        texts={f.translations}
        refused={refused?.startsWith("translations.") ? refused.slice("translations.".length) : undefined}
        detail={detail}
        disabled={disabled}
        onChange={(translations) => set({ translations })}
      />
      <AreaField
        id="proactive-pages"
        label={<Trans>Pages</Trans>}
        hint={
          <Trans>One path per line, up to 10, such as /pricing or /billing/*. The * stands for any characters.</Trans>
        }
        error={
          own("url_patterns") ||
          (wrong ? (
            <Trans>Not a path: {wrong}. Start with / and leave out ? and #.</Trans>
          ) : (
            pages.length > MAX_PAGES && <Trans>List at most 10 pages.</Trans>
          ))
        }
        rows={3}
        dir="ltr"
        spellCheck={false}
        placeholder={"/pricing\n/billing/*"}
        disabled={disabled}
        value={f.pages}
        onChange={(value) => set({ pages: value })}
      />
      <TextField
        id="proactive-delay"
        label={<Trans>Seconds on the page before it shows</Trans>}
        error={
          own("delay_seconds") ||
          (!delayValid(f.delay) && (
            <Trans>
              Use a whole number from {min} to {max}.
            </Trans>
          ))
        }
        inputMode="numeric"
        dir="ltr"
        disabled={disabled}
        value={f.delay}
        onChange={(delay) => set({ delay: delay.trim() })}
      />
      <div className="flex flex-col gap-1.5">
        <CheckLine
          id="proactive-hours"
          title={<Trans>Only during business hours</Trans>}
          checked={f.hoursOnly}
          disabled={disabled}
          onChange={(hoursOnly) => set({ hoursOnly })}
        />
        <CheckLine
          id="proactive-on"
          title={<Trans>On</Trans>}
          checked={f.enabled}
          disabled={disabled}
          onChange={(enabled) => set({ enabled })}
        />
      </div>
    </>
  )
}

export function ProactiveDialog({
  channelId,
  message,
  onClose,
}: {
  channelId: string
  message?: ProactiveMessage
  onClose: () => void
}) {
  const { t } = useLingui()
  const save = useSaveProactive(channelId)
  const [stored] = useState(message)
  const [f, setForm] = useState(() => proactiveForm(stored))
  const body = stored ? proactiveChanges(f, stored) : proactiveInput(f)
  const changed = stored ? Object.keys(body).length > 0 : JSON.stringify(f) !== JSON.stringify(proactiveForm())
  useUnsaved(changed)
  const refused = proactiveErrorField(save.error)
  const full = save.error instanceof ApiError && save.error.code === "limit_reached"
  const name = stored?.name ?? ""
  return (
    <LinkForm
      title={stored ? <Trans>Edit {name}</Trans> : <Trans>Add a proactive message</Trans>}
      submit={stored ? <Trans>Save</Trans> : <Trans>Add</Trans>}
      busy={save.isPending}
      ready={proactiveValid(f)}
      error={refused ? null : full ? t`At most 20 proactive messages. Delete one to add another.` : save.error}
      onSubmit={() => {
        if (!changed) return onClose()
        save.mutate(stored ? { id: stored.id, body } : { body: proactiveInput(f) }, { onSuccess: onClose })
      }}
      onClose={onClose}
    >
      <ProactiveFields
        f={f}
        set={(p) => {
          save.reset()
          setForm((x) => ({ ...x, ...p }))
        }}
        refused={refused}
        detail={save.error instanceof ApiError ? save.error.detail : undefined}
      />
    </LinkForm>
  )
}

export function ProactiveView({ message, onClose }: { message: ProactiveMessage; onClose: () => void }) {
  return (
    <PanelDialog title={message.name} onClose={onClose} className="max-h-[90svh] overflow-y-auto">
      <FieldGroup>
        <ProactiveFields f={proactiveForm(message)} set={() => {}} disabled />
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          <Trans>Close</Trans>
        </Button>
      </DialogFooter>
    </PanelDialog>
  )
}
