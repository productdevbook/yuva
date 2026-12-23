import { Trans, useLingui } from "@lingui/react/macro"
import { BadgeCheckIcon } from "lucide-react"
import { Fragment } from "react"
import { Link } from "@hamur/adapter-react"

import { ProductMark } from "@/components/ProductMark"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { planOf } from "@/features/contact/directory"
import { useContactEntries } from "@/features/contact/entries"
import { PersonField } from "@/features/contact/PersonField"
import { useClearUndeliverable } from "@/features/contact/queries"
import type { Contact, UndeliverableEmail } from "@/lib/api"
import { formatDate, formatRelative, useLanguageName } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { useMinute } from "@/lib/sla"
import { useInboxes } from "@/lib/workspace"

function Refused({ contactId, address }: { contactId: string; address: UndeliverableEmail }) {
  const { t, i18n } = useLingui()
  const clear = useClearUndeliverable(contactId)
  const date = formatDate(address.created_at, i18n.locale)
  const email = address.email
  return (
    <span className="flex flex-col items-start gap-1.5 text-left">
      <span className="y-tn-ba">
        {address.reason === "complaint" ? (
          <Trans>Marked your mail as spam on {date}</Trans>
        ) : (
          <Trans>Refused your mail on {date}</Trans>
        )}
      </span>
      {address.detail && <span className="y-q">{address.detail}</span>}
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

function Section({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return (
    <section data-side className="y-sec">
      <h3>{title}</h3>
      <dl className="y-fa">{children}</dl>
    </section>
  )
}

function Row({ label, children }: { label: React.ReactNode; children: React.ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd dir="auto">{children}</dd>
    </>
  )
}

export function PersonFacts({ contact }: { contact: Contact }) {
  const { t, i18n } = useLingui()
  const language = useLanguageName()
  const inboxes = useInboxes().data
  const { fields, others } = useContactEntries(contact)
  const write = `/inbox?new=conversation&contact=${contact.id}`
  return (
    <Section title={<Trans>About</Trans>}>
      {contact.emails.map((email) => {
        const refused = contact.undeliverable.find((u) => u.email === email)
        return (
          <Fragment key={email}>
            <dt className="y-full">{t`E-mail`}</dt>
            <dd className="y-full y-el" title={email}>
              <Link to={write} className="y-lk" dir="auto">
                {email}
              </Link>
            </dd>
            {refused && (
              <dd className="y-full">
                <Refused contactId={contact.id} address={refused} />
              </dd>
            )}
          </Fragment>
        )
      })}
      {contact.external_ids.map((x) => (
        <Row key={x.inbox_id} label={inboxes?.find((i) => i.id === x.inbox_id)?.name ?? t`User id`}>
          <span className="y-mono inline-flex items-center gap-1">
            {x.external_id}
            {x.verified && <BadgeCheckIcon className="size-3.5 text-(--ok)" aria-label={t`Verified`} />}
          </span>
        </Row>
      ))}
      {fields.map((f) => (
        <Row key={f.id} label={f.name}>
          <PersonField contact={contact} field={f} />
        </Row>
      ))}
      {others.map((e) => (
        <Row key={e.label} label={e.label}>
          {e.value}
        </Row>
      ))}
      {contact.locale && <Row label={t`Language`}>{language(contact.locale)}</Row>}
      <Row label={t`Known since`}>{formatDate(contact.created_at, i18n.locale)}</Row>
    </Section>
  )
}

export function PersonProduct({ contact }: { contact: Contact }) {
  const { t } = useLingui()
  const products = useProducts()
  const own = [...new Set(contact.inboxes.map((i) => productOf(products, i.id)))].filter((p) => p !== undefined)
  const plan = planOf(contact)
  if (own.length === 0 && !plan) return null
  return (
    <Section title={<Trans>Product</Trans>}>
      {own.length > 0 && (
        <Row label={t`Product`}>
          <span className="y-col items-end gap-1">
            {own.map((p) => (
              <span key={p.id} className="y-row">
                <ProductMark inbox={p.inbox} size="sm" />
                <span className="y-el">{p.inbox.name}</span>
              </span>
            ))}
          </span>
        </Row>
      )}
      {plan && <Row label={t`Plan`}>{plan}</Row>}
    </Section>
  )
}

export function PersonTotals({ contact }: { contact: Contact }) {
  const { t, i18n } = useLingui()
  const now = useMinute()
  const activity = contact.activity
  if (!activity) return null
  const last = activity.last_conversation_at
  return (
    <Section title={<Trans>Conversations</Trans>}>
      <Row label={t`Total`}>{i18n.number(activity.conversations)}</Row>
      {last && <Row label={t`Last wrote`}>{formatRelative(last, i18n.locale, now)}</Row>}
    </Section>
  )
}
