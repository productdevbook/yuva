import { Trans } from "@lingui/react/macro"
import { BookOpenIcon, MailPlusIcon, MegaphoneIcon, UserPlusIcon } from "lucide-react"

import { DropdownMenuItem } from "@/components/ui/dropdown-menu"

export type NewThing = "mail" | "person" | "broadcast" | "article"

export function NewItems({ broadcasts, onPick }: { broadcasts: boolean; onPick: (what: NewThing) => void }) {
  return (
    <>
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
    </>
  )
}
