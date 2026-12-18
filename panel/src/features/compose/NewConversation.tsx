import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { FromInput } from "@/components/FromInput"
import { PanelDialog } from "@/components/PanelDialog"
import { PickSelect } from "@/components/PickSelect"
import { SubmitRow } from "@/components/SubmitRow"
import { Command, CommandDialog, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useContact, useContactSearch, useCreateConversation } from "@/features/contact/queries"
import { useDebounced } from "@/hooks/use-debounced"
import type { Contact } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { writesMailbox } from "@/lib/mailbox"
import { catchAllDomain, fromProblem, useOwnSenders } from "@/lib/senders"
import { useSession } from "@/lib/session"
import { useChannelMap, useInboxes } from "@/lib/workspace"

function useWarning(contact: Contact, inboxId: string, kind: string | undefined) {
  const { t } = useLingui()
  if (kind === "email") {
    if (contact.emails.length === 0) return t`This contact has no e-mail address yet.`
    const reachable = contact.emails.some((e) => !contact.undeliverable.some((u) => u.email === e))
    return reachable ? "" : t`Every address of this contact is undeliverable.`
  }
  return kind && !contact.external_ids.some((x) => x.inbox_id === inboxId)
    ? t`They can only be reached by e-mail until they sign in.`
    : ""
}

function StartForm({ contact, subject: first, onClose }: { contact: Contact; subject?: string; onClose: () => void }) {
  const { t } = useLingui()
  const text = useEnumText()
  const { navigate } = useRouter()
  const { membership } = useSession()
  const inboxes = (useInboxes().data ?? []).filter(writesMailbox)
  const channelMap = useChannelMap()
  const create = useCreateConversation()
  const [pickedInbox, setInbox] = useState("")
  const [pickedChannel, setChannel] = useState("")
  const [subject, setSubject] = useState(first ?? "")
  const [from, setFrom] = useState("")
  const known = contact.inboxes.find((i) => inboxes.some((x) => x.id === i.id))?.id
  const inboxId = pickedInbox || known || inboxes[0]?.id || ""
  const channels = [...channelMap.values()].filter((c) => c.inbox_id === inboxId)
  const usual = channels.find((c) => (c.kind === "email") === contact.emails.length > 0) ?? channels[0]
  const channel = channels.find((c) => c.id === pickedChannel) ?? usual
  const domain = catchAllDomain(channel)
  const own = useOwnSenders(domain && channel ? [channel.id] : []).map((a) => a.address.toLowerCase())
  const problem = domain ? fromProblem(from, domain, own) : undefined
  const warning = useWarning(contact, inboxId, channel?.kind)
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault()
        create.mutate(
          {
            inbox_id: inboxId,
            contact_id: contact.id,
            channel_id: channel?.id,
            from_address: domain && from.trim() ? from.trim().toLowerCase() : undefined,
            subject: subject.trim() || undefined,
            assignee_id: membership.member_id,
          },
          { onSuccess: (c) => void navigate(`/inbox/${c.id}`) }
        )
      }}
    >
      <FieldGroup>
        {inboxes.length > 1 && (
          <Field>
            <FieldLabel htmlFor="start-inbox">
              <Trans>Inbox</Trans>
            </FieldLabel>
            <PickSelect
              id="start-inbox"
              value={inboxId}
              options={inboxes.map((i) => [i.id, i.name])}
              onChange={(v) => {
                setInbox(v)
                setChannel("")
                setFrom("")
              }}
            />
          </Field>
        )}
        <Field data-invalid={!!warning || undefined}>
          <FieldLabel htmlFor="start-channel">
            <Trans>Channel</Trans>
          </FieldLabel>
          <PickSelect
            id="start-channel"
            value={channel?.id ?? ""}
            placeholder={t`No channel`}
            options={channels.map((c) => [c.id, `${c.name} · ${text.channel[c.kind]}`])}
            onChange={setChannel}
          />
          {warning && <FieldError>{warning}</FieldError>}
        </Field>
        {domain && (
          <Field>
            <FieldLabel htmlFor="start-from">
              <Trans>Send from</Trans>
            </FieldLabel>
            <FromInput
              id="start-from"
              domain={domain}
              value={from}
              onChange={setFrom}
              suggestions={own}
              problem={problem}
            />
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor="start-subject">
            <Trans>Subject</Trans>
          </FieldLabel>
          <Input id="start-subject" value={subject} maxLength={500} onChange={(e) => setSubject(e.target.value)} />
          <FieldDescription>
            <Trans>It opens assigned to you; write the first message there.</Trans>
          </FieldDescription>
        </Field>
      </FieldGroup>
      <ErrorAlert error={create.error} />
      <SubmitRow
        submit={<Trans>Start conversation</Trans>}
        busy={create.isPending}
        ready={!!inboxId && !warning && !problem}
        onCancel={onClose}
      />
    </form>
  )
}

function ContactPicker({ onPick, onClose }: { onPick: (c: Contact) => void; onClose: () => void }) {
  const { t } = useLingui()
  const [text, setText] = useState("")
  const q = useDebounced(text.trim(), 200)
  const found = useContactSearch(q, q.length >= 2)
  const people = q.length >= 2 ? (found.data ?? []) : []
  return (
    <CommandDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={t`Who is it for?`}
      description={t`Search by name or e-mail address`}
    >
      <Command shouldFilter={false} loop>
        <CommandInput value={text} onValueChange={setText} placeholder={t`Search by name or e-mail address`} />
        <CommandList>
          <CommandEmpty>
            {found.isFetching ? (
              <Trans>Searching…</Trans>
            ) : q.length >= 2 ? (
              <Trans>Nobody matches.</Trans>
            ) : (
              <Trans>Who is it for?</Trans>
            )}
          </CommandEmpty>
          {people.map((p) => (
            <CommandItem key={p.id} value={p.id} onSelect={() => onPick(p)}>
              <span className="truncate">{p.name || p.emails[0] || t`Unnamed contact`}</span>
              {p.name && <span className="truncate text-muted-foreground">{p.emails[0]}</span>}
            </CommandItem>
          ))}
        </CommandList>
      </Command>
    </CommandDialog>
  )
}

export function NewConversation({
  contactId,
  subject,
  onClose,
}: {
  contactId?: string
  subject?: string
  onClose: () => void
}) {
  const given = useContact(contactId)
  const [picked, setPicked] = useState<Contact>()
  const contact = picked ?? given.data
  if (!contact && contactId && !given.error) return null
  if (!contact) return <ContactPicker onPick={setPicked} onClose={onClose} />
  return (
    <PanelDialog
      title={<Trans>New conversation</Trans>}
      description={contact.name || contact.emails[0]}
      onClose={onClose}
    >
      <StartForm contact={contact} subject={subject} onClose={onClose} />
    </PanelDialog>
  )
}
