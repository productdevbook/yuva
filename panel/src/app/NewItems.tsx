import { Trans } from "@lingui/react/macro"
import { ActivityIcon, BookOpenIcon, MailPlusIcon, MegaphoneIcon, SparklesIcon, UserPlusIcon } from "lucide-react"

import { ProductMark } from "@/components/ProductMark"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import type { Inbox } from "@/lib/api"

export type NewThing = "mail" | "person" | "broadcast" | "article" | "incident" | "update"

export function NewItems({
  broadcasts,
  product,
  onPick,
}: {
  broadcasts: boolean
  product?: Inbox
  onPick: (what: NewThing) => void
}) {
  return (
    <>
      <DropdownMenuGroup>
        {product && (
          <DropdownMenuLabel className="flex items-center gap-2">
            <ProductMark inbox={product} size="sm" className="size-4 text-[9px]" />
            <span className="truncate">
              <Trans>For {product.name}</Trans>
            </span>
          </DropdownMenuLabel>
        )}
        <DropdownMenuItem onClick={() => onPick("mail")}>
          <MailPlusIcon />
          <Trans>New e-mail</Trans>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onPick("person")}>
          <UserPlusIcon />
          <Trans>Add a person</Trans>
        </DropdownMenuItem>
        {broadcasts && (
          <DropdownMenuItem onClick={() => onPick("broadcast")}>
            <MegaphoneIcon />
            <Trans>New broadcast</Trans>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={() => onPick("article")}>
          <BookOpenIcon />
          <Trans>New article</Trans>
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem onClick={() => onPick("incident")} className="items-start">
          <ActivityIcon className="mt-0.5" />
          <span className="flex flex-col">
            <Trans>Report a status incident</Trans>
            <span className="text-xs text-muted-foreground">
              <Trans>Shown on the status page</Trans>
            </span>
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => onPick("update")}>
          <SparklesIcon />
          <Trans>Write an update note</Trans>
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </>
  )
}
