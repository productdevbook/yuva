import { Trans, useLingui } from "@lingui/react/macro"

import { ProductMark } from "@/components/ProductMark"
import { useContactPresence } from "@/features/contact/queries"
import type { Contact } from "@/lib/api"
import { formatDate, formatRelative } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { useMinute } from "@/lib/sla"

function Seen({ contact }: { contact: Contact }) {
  const { i18n } = useLingui()
  const now = useMinute()
  const presence = useContactPresence(contact.id).data
  const seen = presence?.last_seen_at ?? contact.activity?.last_seen_at
  if (presence?.online)
    return (
      <span className="text-good">
        <Trans>Online now</Trans>
      </span>
    )
  if (!seen) return null
  const when = formatRelative(seen, i18n.locale, now)
  return (
    <span>
      <Trans>Last seen {when}</Trans>
    </span>
  )
}

export function PersonMeta({ contact }: { contact: Contact }) {
  const { i18n } = useLingui()
  const products = useProducts()
  const company = contact.attributes?.company
  const since = formatDate(contact.created_at, i18n.locale)
  return (
    <>
      {typeof company === "string" && company && (
        <span className="max-w-full truncate font-medium text-foreground" dir="auto" title={company}>
          {company}
        </span>
      )}
      {contact.inboxes.slice(0, 3).map((i) => (
        <span key={i.id} className="flex max-w-full items-center gap-1.5">
          <ProductMark inbox={productOf(products, i.id)?.inbox} size="sm" />
          <span className="truncate" dir="auto" title={i.name}>
            {i.name}
          </span>
        </span>
      ))}
      <span>
        <Trans>First seen {since}</Trans>
      </span>
      <Seen contact={contact} />
    </>
  )
}
