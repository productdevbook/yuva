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
import { formatShort } from "@/lib/format"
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
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const products = useProducts()
  const { setNodeRef, listeners, isDragging, transform } = useDraggable({ id: idea.id })
  const { title, votes } = idea
  const linked = idea.linked_count ?? 0
  const pending = idea.pending_posts ?? 0
  const issue = idea.issues?.[0]
  const names = (idea.linked_contacts ?? [])
    .map((c) => c.name)
    .filter(Boolean)
    .join(", ")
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
        "relative flex-nowrap items-start gap-3 bg-card",
        idea.stage === "shipped" && "border-good/40",
        cursor && "bg-muted",
        isDragging && "z-10 shadow-lg"
      )}
      {...listeners}
    >
      <span
        title={t`${votes} votes`}
        className="flex w-9 shrink-0 flex-col items-center rounded-md border py-1 text-sm leading-none font-medium tabular-nums"
      >
        <ChevronUpIcon aria-hidden className="size-3.5 text-muted-foreground" />
        <span className="sr-only">{t`${votes} votes`}</span>
        <span aria-hidden>{votes}</span>
      </span>
      <ItemContent className="min-w-0">
        <ItemTitle className="line-clamp-3 wrap-anywhere">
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
        {names && (
          <span className="truncate text-xs text-muted-foreground" dir="auto">
            {names}
          </span>
        )}
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          {product && <ProductMark inbox={product.inbox} size="sm" />}
          {linked > 0 ? (
            <Count icon={<MessageSquareTextIcon />} label={t`${linked} linked feedback`} n={linked} />
          ) : (
            <span>
              <Trans>No linked feedback</Trans>
            </span>
          )}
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
          {idea.stage_changed_at && (
            <time dateTime={idea.stage_changed_at}>{formatShort(idea.stage_changed_at, i18n.locale)}</time>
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
