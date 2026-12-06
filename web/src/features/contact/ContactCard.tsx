import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "react-router"

import { formatRelative, formatShort, useEnumText } from "@/components/common/text"
import { PropertyRow } from "@/components/common/PropertiesPanel"
import { languageName } from "@/features/contact/ContactDetails"
import { useContactPresence } from "@/features/contact/queries"
import { useContactEntries } from "@/features/contact/entries"
import { ProductTag } from "@/components/common/ProductTag"
import type { Contact, ConversationListItem } from "@/lib/api"
import { cn } from "@/lib/utils"
import { useChannelMap, useInboxes } from "@/lib/workspace"

export function Seen({ contactId }: { contactId: string }) {
  const { i18n } = useLingui()
  const presence = useContactPresence(contactId).data
  if (!presence || (!presence.online && !presence.last_seen_at)) return null
  const seen = presence.last_seen_at ? formatRelative(presence.last_seen_at, i18n.locale) : ""
  return (
    <p
      className="flex items-center gap-1.5 text-caption text-muted-foreground"
      data-testid="contact-presence"
      data-online={presence.online}
    >
      {presence.online && <span className="size-1.5 shrink-0 rounded-full bg-success" aria-hidden />}
      {presence.online ? <Trans>Online now</Trans> : <Trans>Seen {seen}</Trans>}
    </p>
  )
}

export function ProductRows({ contact }: { contact: Contact }) {
  const { t } = useLingui()
  return (
    <ul className="flex flex-col gap-2" data-testid="contact-products">
      {contact.inboxes.map((i) => {
        const ext = contact.external_ids.find((x) => x.inbox_id === i.id)?.external_id
        return (
          <li key={i.id} className="flex min-w-0 items-center gap-2">
            <ProductTag id={i.id} always />
            <span className="flex-1" />
            {ext && (
              <span className="min-w-0 truncate font-mono text-caption text-faint" title={t`User id: ${ext}`}>
                {ext}
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

export function DetailRows({ contact }: { contact: Contact }) {
  const { t, i18n } = useLingui()
  const entries = useContactEntries(contact).map((e): [string, string, boolean] => [e.label, e.value, e.raw])
  if (contact.locale) entries.push([t`Language`, languageName(contact.locale, i18n.locale), false])
  if (entries.length === 0) return null
  return (
    <div data-testid="attributes">
      {entries.map(([k, v, raw]) => (
        <PropertyRow key={k} label={k}>
          <span className="min-w-0 truncate" lang={raw ? "" : undefined} title={v}>
            {v}
          </span>
        </PropertyRow>
      ))}
    </div>
  )
}

export function BeforeRows({
  items,
  currentId,
  limit,
}: {
  items: ConversationListItem[]
  currentId?: string
  limit?: number
}) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const inboxes = useInboxes().data ?? []
  const channels = useChannelMap()
  const rows = items.filter((c) => c.id !== currentId).slice(0, limit)
  if (rows.length === 0) {
    return (
      <p className="text-faint">
        {currentId ? <Trans>No other conversations.</Trans> : <Trans>No conversations yet.</Trans>}
      </p>
    )
  }
  return (
    <ul className="flex flex-col gap-3" data-testid="contact-conversations">
      {rows.map((c) => {
        const inbox = inboxes.find((i) => i.id === c.inbox_id)
        const channel = c.channel_id ? channels.get(c.channel_id) : undefined
        const title = c.subject || c.last_message?.text
        const kind = c.kind === "feedback" ? t`Feedback` : channel ? text.channel[channel.kind] : undefined
        return (
          <li key={c.id}>
            <Link
              to={`/inbox/${c.id}`}
              className="group flex gap-2.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
              data-testid="contact-conversation"
            >
              <span className="flex min-w-0 flex-1 flex-col leading-snug">
                <span
                  className={cn(
                    "truncate font-medium group-hover:underline",
                    !title && "font-normal text-muted-foreground italic"
                  )}
                >
                  {title || <Trans>No subject</Trans>}
                </span>
                <span className="truncate text-caption text-faint">
                  {[inbox?.name, kind, formatShort(c.last_activity_at, i18n.locale)].filter(Boolean).join(" · ")}
                </span>
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
