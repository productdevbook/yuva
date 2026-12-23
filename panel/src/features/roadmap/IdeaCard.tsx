import { useDraggable } from "@dnd-kit/core"
import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronUpIcon, CircleDotIcon, EllipsisIcon, HourglassIcon, MessageSquareTextIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { MenuButton } from "@/components/MenuButton"
import { ProductMark } from "@/components/ProductMark"
import { Button } from "@/components/ui/button"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import { Item, ItemContent, ItemTitle } from "@/components/ui/item"
import type { Discussion, IdeaStage } from "@/lib/api"
import { IDEA_STAGES, useEnumText } from "@/lib/enums"
import { productOf, useProducts } from "@/lib/products"
import { cn } from "@/lib/utils"

function Count({ icon, label, n }: { icon: React.ReactNode; label: string; n: number }) {
  return (
    <span title={label} className="flex items-center gap-1 tabular-nums [&_svg]:size-3.5">
      {icon}
      <span className="sr-only">{label}</span>
      <span aria-hidden>{n}</span>
    </span>
  )
}

export function IdeaCard({
  idea,
  to,
  cursor,
  inboxId,
  onMove,
}: {
  idea: Discussion
  to: string
  cursor: boolean
  inboxId?: string
  onMove: (to: IdeaStage) => void
}) {
  const { t } = useLingui()
  const text = useEnumText()
  const products = useProducts()
  const { setNodeRef, listeners, isDragging, transform } = useDraggable({ id: idea.id })
  const { title, votes } = idea
  const linked = idea.linked_count ?? 0
  const pending = idea.pending_posts ?? 0
  const issue = idea.issues?.[0]
  const product = inboxId && (products?.length ?? 0) > 1 ? productOf(products, inboxId) : undefined
  return (
    <Item
      ref={setNodeRef}
      size="sm"
      variant="outline"
      role="listitem"
      data-row-id={idea.id}
      style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined}
      className={cn(
        "relative flex-nowrap items-start gap-3 bg-card p-3",
        idea.stage === "shipped" && "border-good/40",
        cursor && "bg-muted",
        isDragging && "z-10 shadow-lg"
      )}
      {...listeners}
    >
      <ItemContent className="min-w-0">
        <span className="flex min-w-0 items-start gap-2">
          {product && <ProductMark inbox={product.inbox} size="xs" className="mt-0.5" />}
          <ItemTitle className="line-clamp-3 min-w-0 flex-1 font-medium wrap-anywhere">
            {/* The browser would follow the link when a drag ends on its own card. */}
            <Link
              to={to}
              dir="auto"
              draggable={false}
              className={cn(
                "outline-none after:absolute after:inset-0 focus-visible:underline",
                isDragging && "pointer-events-none"
              )}
            >
              {title}
            </Link>
          </ItemTitle>
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground">
          <span className="flex items-center gap-1 tabular-nums [&_svg]:size-3.5">
            <ChevronUpIcon aria-hidden />
            {t`${votes} votes`}
          </span>
          <span className="flex items-center gap-1 tabular-nums [&_svg]:size-3.5">
            <MessageSquareTextIcon aria-hidden />
            {t`${linked} linked feedback`}
          </span>
          {issue && (
            <span title={issue.title} className="flex items-center gap-1 [&_svg]:size-3.5">
              <CircleDotIcon aria-hidden />
              {issue.key}
            </span>
          )}
          {pending > 0 && (
            <Count
              icon={<HourglassIcon className="text-warn" />}
              label={t`${pending} posts waiting for approval`}
              n={pending}
            />
          )}
        </span>
      </ItemContent>
      <span className="relative z-1" onMouseDown={(e) => e.stopPropagation()}>
        <MenuButton
          align="end"
          button={
            <Button variant="ghost" size="icon-xs" aria-label={t`Move ${title}`}>
              <EllipsisIcon />
            </Button>
          }
        >
          <DropdownMenuGroup>
            <DropdownMenuLabel>
              <Trans>Move to</Trans>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {IDEA_STAGES.filter((s) => s !== idea.stage).map((s) => (
              <DropdownMenuItem key={s} onClick={() => onMove(s)}>
                {text.stage[s]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </MenuButton>
      </span>
    </Item>
  )
}
