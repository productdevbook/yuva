import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { SubmitRow } from "@/components/SubmitRow"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { useSendTest } from "@/features/broadcasts/broadcastQueries"
import { usePersonName } from "@/features/contact/name"
import { useContactSearch } from "@/features/contact/queries"
import { useDesignLocales } from "@/features/designs/queries"
import { useDebounced } from "@/hooks/use-debounced"
import type { Broadcast, Contact } from "@/lib/api"
import { formatRelative, useLanguageName } from "@/lib/format"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"
import { memberName, useMembers } from "@/lib/workspace"

const MAX = 5
const AUTO = "auto"

function PickContact({ value, onChange }: { value: Contact | null; onChange: (c: Contact | null) => void }) {
  const { t } = useLingui()
  const name = usePersonName()
  const [typed, setTyped] = useState("")
  const found = useContactSearch(useDebounced(typed.trim(), 200), true).data ?? []
  return (
    <Combobox
      items={found}
      filter={null}
      value={value}
      onValueChange={onChange}
      onInputValueChange={setTyped}
      itemToStringLabel={(c: Contact) => name(c)}
      isItemEqualToValue={(a: Contact, b: Contact) => a.id === b.id}
    >
      <ComboboxInput id="test-contact" placeholder={t`Filled with sample values.`} showClear={!!value} />
      <ComboboxContent>
        <ComboboxEmpty>
          <Trans>Nobody found</Trans>
        </ComboboxEmpty>
        <ComboboxList>
          {(c: Contact) => (
            <ComboboxItem key={c.id} value={c}>
              <span className="truncate">{name(c)}</span>
              <span className="truncate text-muted-foreground">{c.emails[0]}</span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}

export function TestForm({ b, onClose }: { b: Broadcast; onClose: () => void }) {
  const { t, i18n } = useLingui()
  const { membership } = useSession()
  const team = useMembers().data ?? []
  const language = useLanguageName()
  const tags = useDesignLocales(b.design_id ?? "")
  const [members, setMembers] = useState([membership.member_id])
  const [contact, setContact] = useState<Contact | null>(null)
  const [locale, setLocale] = useState(AUTO)
  const send = useSendTest(b.id)
  const last = b.last_test_at && formatRelative(b.last_test_at, i18n.locale)
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault()
        send.mutate(
          { member_ids: members, contact_id: contact?.id, locale: locale === AUTO ? undefined : locale },
          {
            onSuccess: (r) => {
              const sentTo = r.sent_to.join(", ")
              toast(t`On its way to ${sentTo}`)
              onClose()
            },
          }
        )
      }}
    >
      <FieldGroup className="max-h-[60svh] overflow-y-auto p-1">
        <FieldSet>
          <FieldLegend variant="label">
            <Trans>Send to</Trans>
          </FieldLegend>
          <FieldDescription>
            <Trans>
              Tests go only to members of the workspace, at most five at a time, with [Test] before the subject.
            </Trans>
          </FieldDescription>
          <div className="flex max-h-48 flex-col gap-2.5 overflow-y-auto">
            {team.map((m) => {
              const on = members.includes(m.id)
              return (
                <Field key={m.id} orientation="horizontal">
                  <Checkbox
                    id={`test-${m.id}`}
                    checked={on}
                    disabled={!on && members.length >= MAX}
                    onCheckedChange={() => setMembers(on ? members.filter((id) => id !== m.id) : [...members, m.id])}
                  />
                  <FieldLabel htmlFor={`test-${m.id}`} className="min-w-0 font-normal">
                    {memberName(m)}
                    {m.name && <span className="truncate text-muted-foreground">{m.email}</span>}
                  </FieldLabel>
                </Field>
              )
            })}
          </div>
        </FieldSet>
        <Field>
          <FieldLabel htmlFor="test-contact">
            <Trans>Fill the test with a contact’s values</Trans>
          </FieldLabel>
          <PickContact value={contact} onChange={setContact} />
          <FieldDescription>
            <Trans>The test still goes only to the members you picked, never to the contact.</Trans>
          </FieldDescription>
        </Field>
        {tags.length > 1 && (
          <Field>
            <FieldLabel htmlFor="test-language">
              <Trans>Language</Trans>
            </FieldLabel>
            <PickSelect
              id="test-language"
              value={locale}
              options={[
                [AUTO, contact ? t`The contact’s language` : t`Fallback language`],
                ...tags.map((tag): [string, string] => [tag, language(tag)]),
              ]}
              onChange={setLocale}
            />
          </Field>
        )}
      </FieldGroup>
      {last && (
        <p className="text-sm text-muted-foreground">
          <Trans>Last test {last}</Trans>
        </p>
      )}
      <ErrorAlert error={send.error} />
      <SubmitRow
        submit={<Trans>Send a test</Trans>}
        busy={send.isPending}
        ready={members.length > 0}
        onCancel={onClose}
      />
    </form>
  )
}
