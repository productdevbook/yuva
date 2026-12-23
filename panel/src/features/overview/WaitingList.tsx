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
    <Link to={`/inbox/${c.id}`} className="y-wrow">
      <PersonAvatar name={name} />
      <span className="y-col min-w-0">
        <span className="y-row min-w-0">
          <b className="y-b5 y-el" dir="auto">
            {name}
          </b>
          {c.sla && <SlaBadge sla={c.sla} />}
        </span>
        <span className="y-s13 y-q y-el" dir="auto">
          {product && <ProductMark inbox={product} size="xs" className="me-1 inline-grid align-[-3px]" />}
          {[product?.name, kind && source[kind], c.subject || t`No subject`].filter(Boolean).join(" · ")}
        </span>
      </span>
      <span className="y-col items-end">
        {c.waiting_since && <Wait since={c.waiting_since} className="y-w text-sm" />}
        <span className="y-s12 y-q">{member ? memberName(member) : t`Unassigned`}</span>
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
            <span className="y-s13 y-tn-ba y-b5">
              <Plural
                value={late}
                one="# conversation is past its reply target"
                other="# conversations are past their reply target"
              />
            </span>
          )}
          <span className="y-ac">
            <Link to="/inbox" className="y-lk">
              <Trans>Open the inbox</Trans>
            </Link>
          </span>
        </>
      }
    >
      <div className="-mt-px flex flex-col">
        {rows.slice(0, SHOWN).map((c) => (
          <WaitRow key={c.id} c={c} products={products} />
        ))}
      </div>
      {page && rows.length === 0 && (
        <div className="y-empty">
          <p>
            {who === "mine" ? (
              <Trans>No conversation assigned to you is waiting for a reply.</Trans>
            ) : (
              <Trans>Nobody is waiting for your reply.</Trans>
            )}
          </p>
        </div>
      )}
    </Box>
  )
}
