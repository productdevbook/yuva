import { Trans, useLingui } from "@lingui/react/macro"
import { BadgeCheckIcon } from "lucide-react"

import { CopyValue } from "@/components/CopyValue"
import { ErrorAlert } from "@/components/ErrorAlert"
import type { FactRow } from "@/components/Facts"
import { Button } from "@/components/ui/button"
import { useContactEntries } from "@/features/contact/entries"
import { PersonField } from "@/features/contact/PersonField"
import { useClearUndeliverable } from "@/features/contact/queries"
import { Side } from "@/features/contact/Side"
import type { Contact, UndeliverableEmail } from "@/lib/api"
import { formatDate, useLanguageName } from "@/lib/format"
import { useInboxes } from "@/lib/workspace"

function Refused({ contactId, address }: { contactId: string; address: UndeliverableEmail }) {
  const { t, i18n } = useLingui()
  const clear = useClearUndeliverable(contactId)
  const date = formatDate(address.created_at, i18n.locale)
  const email = address.email
  return (
    <span className="flex flex-col items-start gap-1.5 pt-0.5">
      <span className="text-destructive">
        {address.reason === "complaint" ? (
          <Trans>Marked your mail as spam on {date}</Trans>
        ) : (
          <Trans>Refused your mail on {date}</Trans>
        )}
      </span>
      {address.detail && <span className="text-muted-foreground">{address.detail}</span>}
      <Button
        variant="outline"
        size="xs"
        disabled={clear.isPending}
        onClick={() => clear.mutate(email)}
        aria-label={t`Allow e-mail to ${email} again`}
      >
        <Trans>Allow again</Trans>
      </Button>
      <ErrorAlert error={clear.error} />
    </span>
  )
}

export function PersonFacts({ contact }: { contact: Contact }) {
  const { t, i18n } = useLingui()
  const language = useLanguageName()
  const inboxes = useInboxes().data
  const { fields, others } = useContactEntries(contact)
  const rows: FactRow[] = [
    ...contact.emails.map((email): [string, React.ReactNode] => {
      const refused = contact.undeliverable.find((u) => u.email === email)
      return [
        t`E-mail`,
        <>
          <CopyValue value={email} />
          {refused && <Refused contactId={contact.id} address={refused} />}
        </>,
      ]
    }),
    ...contact.external_ids.map((x): [string, React.ReactNode] => {
      const product = inboxes?.find((i) => i.id === x.inbox_id)?.name
      return [
        product ?? t`User id`,
        <span key={x.inbox_id} className="flex flex-col gap-0.5">
          <span className="flex items-center gap-1.5 font-mono">
            {x.external_id}
            {x.verified && <BadgeCheckIcon className="size-3.5 text-good" aria-label={t`Verified`} />}
          </span>
          {x.verified && (
            <span className="text-xs text-muted-foreground">
              <Trans>Verified with an identity token when they signed in</Trans>
            </span>
          )}
        </span>,
      ]
    }),
    ...fields.map((f): FactRow => [f.name, <PersonField key={f.id} contact={contact} field={f} />, f.id]),
    ...others.map((e): FactRow => [e.label, e.value]),
    ...(contact.locale ? [[t`Language`, language(contact.locale)] as [string, string]] : []),
    [t`Known since`, formatDate(contact.created_at, i18n.locale)],
  ]
  return (
    <Side title={<Trans>About</Trans>}>
      <dl className="flex flex-col gap-2.5">
        {rows.map(([label, value, key], i) => (
          <div key={key ?? i} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3">
            <dt className="truncate text-muted-foreground">{label}</dt>
            <dd className="wrap-anywhere" dir="auto">
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </Side>
  )
}
