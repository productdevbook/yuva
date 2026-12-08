import { Trans, useLingui } from "@lingui/react/macro"

import { PersonAvatar } from "@/components/PersonAvatar"
import { ProductMark } from "@/components/ProductMark"
import { Badge } from "@/components/ui/badge"
import { Wait } from "@/components/Wait"
import type { ConversationListItem } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatRelative } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { useMinute } from "@/lib/sla"
import { useSourceText } from "@/lib/source"
import { memberName, useMemberMap } from "@/lib/workspace"

export function CommandPreview({ c }: { c: ConversationListItem }) {
  const { t, i18n } = useLingui()
  const now = useMinute()
  const products = useProducts() ?? []
  const members = useMemberMap()
  const { statusOf } = useEnumText()
  const source = useSourceText()
  const product = productOf(products, c.inbox_id)?.inbox
  const assignee = c.assignee_id ? members.get(c.assignee_id) : undefined
  const contact = c.contact.name || c.contact.email || t`Unnamed contact`
  const last = c.last_message
  return (
    <div className="flex min-w-0 flex-col gap-3 p-4 text-sm">
      <span className="text-xs text-muted-foreground">
        <Trans>Preview</Trans>
      </span>
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-medium" dir="auto">
          {c.subject || last?.text || contact}
        </h3>
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          {product && <ProductMark inbox={product} size="sm" className="size-4 text-[9px]" />}
          <span className="truncate">
            {[product?.name, contact, c.channel_kind && source[c.channel_kind]].filter(Boolean).join(" · ")}
          </span>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge variant="outline">{statusOf(c.status, c.kind)}</Badge>
        {c.waiting_since && (
          <Badge variant="outline">
            <Wait since={c.waiting_since} />
          </Badge>
        )}
      </div>
      {last && !last.redacted && (
        <div className="flex flex-col gap-1 border-t pt-3">
          <span className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{last.author_type === "contact" ? contact : t`Team`}</span>
            {" · "}
            {formatRelative(last.created_at, i18n.locale, now)}
          </span>
          <p className="line-clamp-6 whitespace-pre-line" dir="auto">
            {last.text}
          </p>
        </div>
      )}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 border-t pt-3 text-xs">
        <dt className="text-muted-foreground">
          <Trans>Assigned</Trans>
        </dt>
        <dd className="flex items-center gap-1.5">
          {assignee ? (
            <>
              <PersonAvatar name={memberName(assignee)} size="sm" />
              {memberName(assignee)}
            </>
          ) : (
            <span className="text-muted-foreground">
              <Trans>Nobody</Trans>
            </span>
          )}
        </dd>
        {c.labels.length > 0 && (
          <>
            <dt className="text-muted-foreground">
              <Trans>Labels</Trans>
            </dt>
            <dd>{c.labels.length}</dd>
          </>
        )}
      </dl>
    </div>
  )
}
