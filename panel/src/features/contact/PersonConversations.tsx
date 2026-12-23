import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { ListTabs } from "@/components/List"
import { ListError } from "@/components/ListError"
import { Pill, type PillTone } from "@/components/Pill"
import { ProductMark } from "@/components/ProductMark"
import { RowSkeletons } from "@/components/RowSkeletons"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useConversations } from "@/features/inbox/queries"
import type { Contact, ConversationListItem } from "@/lib/api"
import { useEnumText, usePreviewText } from "@/lib/enums"
import { formatDateTime, formatShort } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { useChannelMap } from "@/lib/workspace"

type Show = "all" | "open" | "done"

const TONES: Partial<Record<ConversationListItem["status"], PillTone>> = { open: "warn", closed: "good" }

function ConversationItem({ c }: { c: ConversationListItem }) {
  const { i18n } = useLingui()
  const text = useEnumText()
  const preview = usePreviewText()
  const inbox = productOf(useProducts(), c.inbox_id)?.inbox
  const channel = useChannelMap().get(c.channel_id ?? "")
  const last = c.last_message ? preview(c.last_message) : ""
  return (
    <Link to={`/inbox/${c.id}`} className="y-li">
      <ProductMark inbox={inbox} size="sm" />
      <span className="y-grow">
        <span className="y-t y-el block" dir="auto">
          {c.subject || last || <Trans>No subject</Trans>}
        </span>
        <span className="y-sub y-el block">
          {channel && <>{text.channel[channel.kind]} · </>}
          <time dateTime={c.last_activity_at} title={formatDateTime(c.last_activity_at, i18n.locale)}>
            {formatShort(c.last_activity_at, i18n.locale)}
          </time>
        </span>
      </span>
      <Pill tone={TONES[c.status]}>{text.statusOf(c.status, c.kind)}</Pill>
    </Link>
  )
}

export function PersonConversations({ contact }: { contact: Contact }) {
  const { t } = useLingui()
  const [show, setShow] = useState<Show>("all")
  const query = useConversations({
    contact_id: contact.id,
    status: show === "all" ? undefined : [show === "open" ? "open" : "closed"],
  })
  const items = query.data?.pages.flatMap((p) => p.items) ?? []
  return (
    <section className="y-cd" aria-label={t`Conversations`}>
      <ListTabs
        label={t`Conversations`}
        current={show}
        tabs={[
          { key: "all", label: t`All`, count: contact.activity?.conversations, onPick: () => setShow("all") },
          { key: "open", label: t`Open`, count: contact.activity?.open_conversations, onPick: () => setShow("open") },
          { key: "done", label: t`Done`, onPick: () => setShow("done") },
        ]}
      />
      {query.error && !query.data ? (
        <div className="y-cb">
          <ListError error={query.error} onRetry={() => void query.refetch()} />
        </div>
      ) : query.isPending ? (
        <div className="y-cb">
          <RowSkeletons count={4} />
        </div>
      ) : items.length === 0 ? (
        <div className="y-empty">
          <p>
            <Trans>No conversations here.</Trans>
          </p>
        </div>
      ) : (
        items.map((c) => <ConversationItem key={c.id} c={c} />)
      )}
      {query.hasNextPage && (
        <div className="y-cf">
          <MoreButton query={query} />
        </div>
      )}
    </section>
  )
}
