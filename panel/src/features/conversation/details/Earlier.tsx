import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { Item, ItemContent, ItemGroup } from "@/components/ui/item"
import { useCurrent } from "@/features/conversation/current"
import { Section } from "@/features/conversation/details/Section"
import { inboxHref } from "@/features/inbox/address"
import { useConversations } from "@/features/inbox/queries"
import { useQueryString } from "@/hooks/use-query"
import { useEnumText } from "@/lib/enums"
import { formatShort } from "@/lib/format"
import { useInboxes } from "@/lib/workspace"

const LIMIT = 8

export function Earlier() {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const { c } = useCurrent()
  const search = useQueryString()
  const inboxes = useInboxes().data ?? []
  const found = useConversations({ contact_id: c.contact_id }).data?.pages.flatMap((p) => p.items) ?? []
  const items = found.filter((o) => o.id !== c.id).slice(0, LIMIT)
  return (
    <Section title={<Trans>Earlier conversations</Trans>} part="earlier">
      {items.length === 0 && (
        <p className="text-muted-foreground">
          <Trans>This is their first conversation.</Trans>
        </p>
      )}
      <ItemGroup className="gap-0!">
        {items.map((o) => (
          <Item key={o.id} size="xs" className="-mx-2" render={<Link to={inboxHref(search, {}, o.id)} />}>
            <ItemContent className="min-w-0">
              <span className="truncate">{o.subject || o.last_message?.text || t`No subject`}</span>
              <span className="truncate text-muted-foreground">
                {[
                  inboxes.length > 1 && inboxes.find((i) => i.id === o.inbox_id)?.name,
                  text.statusOf(o.status),
                  formatShort(o.last_activity_at, i18n.locale),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </ItemContent>
          </Item>
        ))}
      </ItemGroup>
    </Section>
  )
}
