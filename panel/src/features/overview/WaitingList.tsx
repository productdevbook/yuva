import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { Box } from "@/components/Box"
import { PersonAvatar } from "@/components/PersonAvatar"
import { ProductMark } from "@/components/ProductMark"
import { Seg } from "@/components/Seg"
import { SlaBadge } from "@/components/SlaBadge"
import { Wait } from "@/components/Wait"
import type { Home } from "@/features/overview/data"
import { useConversations } from "@/features/inbox/queries"
import type { ConversationListItem } from "@/lib/api"
import { productOf, type Product } from "@/lib/products"
import { useContactName, useSourceText } from "@/lib/source"
import { memberName, useChannelMap, useMemberMap } from "@/lib/workspace"

const SHOWN = 8

function WaitRow({ c, products }: { c: ConversationListItem; products: Product[] }) {
  const { t } = useLingui()
  const contactName = useContactName()
  const source = useSourceText()
  const channel = useChannelMap().get(c.channel_id ?? "")
  const member = useMemberMap().get(c.assignee_id ?? "")
  const product = productOf(products, c.inbox_id)?.inbox
  const name = contactName(c, channel, c.contact.name, c.contact.email)
  const kind = c.channel_kind ?? channel?.kind
  return (
    <Link
      to={`/inbox/${c.id}`}
      className="grid min-h-14 grid-cols-[32px_minmax(0,1fr)_auto] items-center gap-3 border-t px-4 py-2 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <PersonAvatar name={name} />
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate font-medium" dir="auto">
            {name}
          </span>
          {c.sla && <SlaBadge sla={c.sla} />}
        </span>
        <span className="flex min-w-0 items-center gap-1 text-[13px] text-ink-quiet">
          {product && <ProductMark inbox={product} size="xs" />}
          <span className="truncate" dir="auto">
            {[product?.name, kind && source[kind], c.subject || t`No subject`].filter(Boolean).join(" · ")}
          </span>
        </span>
      </span>
      <span className="flex flex-col items-end">
        {c.waiting_since && <Wait since={c.waiting_since} className="text-sm font-semibold" />}
        <span className="text-xs text-ink-quiet">{member ? memberName(member) : t`Unassigned`}</span>
      </span>
    </Link>
  )
}

export function WaitingList({ home, products }: { home: Home; products: Product[] }) {
  const { t } = useLingui()
  const [who, setWho] = useState<"all" | "mine">("all")
  const list = useConversations({
    status: ["open"],
    sort: "waiting",
    automatic: false,
    ...(who === "mine" ? { assignee: "me" } : {}),
  })
  const page = list.data?.pages[0]
  const rows = (page?.items ?? []).filter((c) => c.waiting_since)
  const conversations = who === "all" ? home.inbox.waiting : rows.length
  const late = home.inbox.sla_breached
  return (
    <Box
      label={t`Waiting for a reply`}
      title={<Trans>Waiting for a reply</Trans>}
      note={<Plural value={conversations} one="# conversation" other="# conversations" />}
      actions={
        <Seg
          label={t`Whose`}
          value={who}
          onChange={setWho}
          options={[
            ["all", t`All`],
            ["mine", t`Assigned to you`],
          ]}
        />
      }
      foot={
        <>
          {late > 0 && (
            <span className="font-medium text-late">
              <Plural
                value={late}
                one="# conversation is past its reply target"
                other="# conversations are past their reply target"
              />
            </span>
          )}
          <Link to="/inbox" className="ms-auto font-medium text-link hover:underline">
            <Trans>Open the inbox</Trans>
          </Link>
        </>
      }
    >
      <div className="-mt-px flex flex-col">
        {rows.slice(0, SHOWN).map((c) => (
          <WaitRow key={c.id} c={c} products={products} />
        ))}
      </div>
      {page && rows.length === 0 && (
        <p className="px-4 py-12 text-center text-ink-quiet">
          {who === "mine" ? (
            <Trans>No conversation assigned to you is waiting for a reply.</Trans>
          ) : (
            <Trans>Nobody is waiting for your reply.</Trans>
          )}
        </p>
      )}
    </Box>
  )
}
