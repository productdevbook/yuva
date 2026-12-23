import { useDraggable } from "@dnd-kit/core"
import { useLingui } from "@lingui/react/macro"
import { ChevronUpIcon, CircleDotIcon, HourglassIcon, MessageSquareIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { ProductMark } from "@/components/ProductMark"
import type { Discussion } from "@/lib/api"
import { productOf, useProducts } from "@/lib/products"
import { cn } from "@/lib/utils"

export function IdeaCard({
  idea,
  to,
  cursor,
  inboxId,
}: {
  idea: Discussion
  to: string
  cursor: boolean
  inboxId?: string
}) {
  const { t } = useLingui()
  const products = useProducts()
  const { setNodeRef, listeners, isDragging, transform } = useDraggable({ id: idea.id })
  const { title, votes } = idea
  const linked = idea.linked_count ?? 0
  const pending = idea.pending_posts ?? 0
  const issue = idea.issues?.[0]
  const product = inboxId && (products?.length ?? 0) > 1 ? productOf(products, inboxId) : undefined
  return (
    <div
      ref={setNodeRef}
      role="listitem"
      data-row-id={idea.id}
      style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined}
      className={cn("y-idea relative", cursor && "bg-(--noz)", isDragging && "z-10 shadow-lg")}
      {...listeners}
    >
      <span className="y-row items-start">
        {product && <ProductMark inbox={product.inbox} size="xs" className="mt-0.5" />}
        <b className="y-b5 y-grow wrap-anywhere">
          {/* The browser would follow the link when a drag ends on its own card. */}
          <Link
            to={to}
            dir="auto"
            draggable={false}
            className={cn("after:absolute after:inset-0", isDragging && "pointer-events-none")}
          >
            {title}
          </Link>
        </b>
      </span>
      <span className="y-row y-wrap y-mt8">
        <span className="y-vote">
          <ChevronUpIcon aria-hidden className="y-i" size={14} />
          {t`${votes} votes`}
        </span>
        <span className="y-vote">
          <MessageSquareIcon aria-hidden className="y-i" size={14} />
          {t`${linked} linked feedback`}
        </span>
        {issue && (
          <span title={issue.title} className="y-vote">
            <CircleDotIcon aria-hidden className="y-i" size={14} />
            {issue.key}
          </span>
        )}
        {pending > 0 && (
          <span title={t`${pending} posts waiting for approval`} className="y-vote y-tn-wa">
            <HourglassIcon aria-hidden className="y-i" size={14} />
            <span className="sr-only">{t`${pending} posts waiting for approval`}</span>
            <span aria-hidden>{pending}</span>
          </span>
        )}
      </span>
    </div>
  )
}
