import { Trans, useLingui } from "@lingui/react/macro"

import { MemberAvatar } from "@/components/common/Avatar"
import { MenuPopup } from "@/components/common/MenuPopup"
import { keyLabel, SHORTCUTS } from "@/components/common/shortcuts"
import { toast } from "@/components/common/Toast"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
} from "@/components/ui/dropdown-menu"
import type { ThreadContext } from "@/features/conversation/messages/context"
import type { Mail } from "@/features/conversation/messages/EmailBody"
import { rawMessageUrl, type Message } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useAssignableMembers } from "@/lib/workspace"

export type LetterActions = { mail: Mail; onFilter?: () => void; onRecipients?: () => void }

function Mates({ m, ctx }: { m: Message; ctx: ThreadContext }) {
  const me = useSession().membership.member_id
  const mates = useAssignableMembers(ctx.inboxId).filter((x) => x.id !== me)
  if (mates.length === 0) return null
  return (
    <>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuLabel>
          <Trans>Forward as a note mentioning</Trans>
        </DropdownMenuLabel>
        {mates.map((x) => (
          <DropdownMenuItem key={x.id} onClick={() => ctx.onForward?.(m, x)} data-testid="forward-to">
            <MemberAvatar
              name={x.name || x.email}
              online={x.online}
              away={x.availability === "away"}
              className="size-5"
            />
            <span className="truncate">{x.name || x.email}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuGroup>
    </>
  )
}

function LetterItems({ m, mail, onFilter, onRecipients }: LetterActions & { m: Message }) {
  const { workspaceId } = useSession()
  const { waiting, originalHtml, canOriginal, dark, asSent } = mail
  const raw = m.email?.raw
  if (!canOriginal && !onFilter && !raw && !onRecipients) return null
  return (
    <>
      <DropdownMenuSeparator />
      {onRecipients && (
        <DropdownMenuItem onClick={onRecipients} data-testid="show-recipients">
          <Trans>Recipients</Trans>
        </DropdownMenuItem>
      )}
      {!waiting && canOriginal && (
        <DropdownMenuItem onClick={mail.toggleOriginal} data-testid="original-toggle">
          {originalHtml ? <Trans>Show reading view</Trans> : <Trans>Show original</Trans>}
        </DropdownMenuItem>
      )}
      {!waiting && originalHtml && dark && (
        <DropdownMenuItem onClick={mail.toggleAsSent} data-testid="as-sent-toggle">
          {asSent ? <Trans>Darken</Trans> : <Trans>Show as sent</Trans>}
        </DropdownMenuItem>
      )}
      {onFilter && (
        <DropdownMenuItem onClick={onFilter} data-testid="mail-filter-like">
          <Trans>Filter messages like this</Trans>
        </DropdownMenuItem>
      )}
      {raw && (
        <DropdownMenuItem render={<a href={rawMessageUrl(m.id, workspaceId)} download />} data-testid="raw-download">
          <Trans>Download the original e-mail (.eml)</Trans>
        </DropdownMenuItem>
      )}
    </>
  )
}

export default function MessageItems({ m, ctx, letter }: { m: Message; ctx: ThreadContext; letter?: LetterActions }) {
  const { t } = useLingui()
  const text = m.body.trim()
  const removable = !!ctx.canRemove?.(m)
  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => toast(t`Copied`),
      () => toast(t`Could not copy`)
    )
  return (
    <MenuPopup align="end" className="max-h-vh-50 w-65 max-w-viewport overflow-y-auto">
      {ctx.onQuote && text && (
        <DropdownMenuItem onClick={() => ctx.onQuote?.(m)} data-testid="message-quote">
          <Trans>Reply with a quote</Trans>
        </DropdownMenuItem>
      )}
      {text && (
        <DropdownMenuItem onClick={copy} data-testid="message-copy">
          <Trans>Copy</Trans>
        </DropdownMenuItem>
      )}
      {ctx.onForwardMail && m.kind === "message" && (
        <DropdownMenuItem onClick={() => ctx.onForwardMail?.(m)} data-testid="forward-mail">
          <span className="flex-1">
            <Trans>Forward by e-mail…</Trans>
          </span>
          <DropdownMenuShortcut>{keyLabel(SHORTCUTS.forward).join("")}</DropdownMenuShortcut>
        </DropdownMenuItem>
      )}
      {letter && <LetterItems m={m} {...letter} />}
      {removable && (
        <DropdownMenuItem variant="destructive" onClick={() => ctx.onRemove?.(m)} data-testid="message-remove">
          <span className="flex-1">
            <Trans>Remove</Trans>
          </span>
          <DropdownMenuShortcut>Del</DropdownMenuShortcut>
        </DropdownMenuItem>
      )}
      {ctx.onForward && <Mates m={m} ctx={ctx} />}
    </MenuPopup>
  )
}
