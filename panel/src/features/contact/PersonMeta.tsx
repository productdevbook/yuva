import { Trans, useLingui } from "@lingui/react/macro"

import { useContactPresence } from "@/features/contact/queries"
import type { Contact } from "@/lib/api"
import { formatRelative } from "@/lib/format"
import { useMinute } from "@/lib/sla"

function Seen({ contact, lead }: { contact: Contact; lead: boolean }) {
  const { i18n } = useLingui()
  const now = useMinute()
  const presence = useContactPresence(contact.id).data
  const seen = presence?.last_seen_at ?? contact.activity?.last_seen_at
  if (presence?.online)
    return (
      <>
        {lead && " · "}
        <span className="y-tn-ok">
          <Trans>Online now</Trans>
        </span>
      </>
    )
  if (!seen) return null
  const when = formatRelative(seen, i18n.locale, now)
  return (
    <>
      {lead && " · "}
      <Trans>Last seen {when}</Trans>
    </>
  )
}

export function PersonMeta({ contact }: { contact: Contact }) {
  const company = contact.attributes?.company
  const parts = [
    typeof company === "string" && company ? company : undefined,
    contact.emails[0],
    ...contact.inboxes.slice(0, 3).map((i) => i.name),
  ].filter((p) => p !== undefined)
  return (
    <span className="min-w-0" dir="auto">
      {parts.join(" · ")}
      <Seen contact={contact} lead={parts.length > 0} />
    </span>
  )
}
