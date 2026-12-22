import { Trans, useLingui } from "@lingui/react/macro"

import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import type { ThreadContext } from "@/features/conversation/messages/context"
import type { Mail } from "@/features/conversation/messages/useMail"
import { canStartSplit } from "@/features/conversation/split"
import { rawMessageUrl, type Message } from "@/lib/api"
import { useSession } from "@/lib/session"
import { keyLabel, SHORTCUTS } from "@/lib/shortcuts"
import { toast } from "@/lib/toast"
import { memberName, useAssignableMembers } from "@/lib/workspace"

export type LetterActions = {
  mail: Mail
  several: boolean
  recipients?: { open: boolean; toggle: () => void }
}

function Mates({ m, ctx }: { m: Message; ctx: ThreadContext }) {
  const me = useSession().membership.member_id
  const mates = useAssignableMembers(ctx.inboxId).filter((x) => x.id !== me)
  if (mates.length === 0) return null
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Trans>Forward as a note mentioning</Trans>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="max-h-80 w-52 overflow-y-auto">
        {mates.map((x) => (
          <DropdownMenuItem key={x.id} onClick={() => ctx.onForward?.(m, x)}>
            <span className="truncate">{memberName(x)}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

function LetterItems({ m, mail }: LetterActions & { m: Message }) {
  const { workspaceId } = useSession()
  const { waiting, originalHtml, canOriginal, dark, asSent } = mail
  const raw = m.email?.raw
  if (!canOriginal && !raw) return null
  return (
    <>
      <DropdownMenuSeparator />
      {!waiting && canOriginal && (
        <DropdownMenuItem onClick={mail.toggleOriginal}>
          {originalHtml ? <Trans>Show reading view</Trans> : <Trans>Show original</Trans>}
        </DropdownMenuItem>
      )}
      {!waiting && originalHtml && dark && (
        <DropdownMenuItem onClick={mail.toggleAsSent}>
          {asSent ? <Trans>Darken</Trans> : <Trans>Show as sent</Trans>}
        </DropdownMenuItem>
      )}
      {raw && (
        <DropdownMenuItem render={<a href={rawMessageUrl(m.id, workspaceId)} download />}>
          <Trans>Download the original e-mail (.eml)</Trans>
        </DropdownMenuItem>
      )}
    </>
  )
}

function Keys({ name }: { name: keyof typeof SHORTCUTS }) {
  return <DropdownMenuShortcut>{keyLabel(SHORTCUTS[name]).join("")}</DropdownMenuShortcut>
}

export function MessageItems({ m, ctx, letter }: { m: Message; ctx: ThreadContext; letter?: LetterActions }) {
  const { t } = useLingui()
  const text = m.body.trim()
  const copy = () => {
    navigator.clipboard.writeText(text).then(
      () => toast(t`Copied`),
      () => toast(t`Could not copy`)
    )
  }
  return (
    <>
      {ctx.onReply && m.kind === "message" && (
        <DropdownMenuItem onClick={() => ctx.onReply?.(m, false)}>
          <Trans>Reply</Trans>
          <Keys name="reply" />
        </DropdownMenuItem>
      )}
      {ctx.onReply && letter?.several && (
        <DropdownMenuItem onClick={() => ctx.onReply?.(m, true)}>
          <Trans>Reply all</Trans>
          <Keys name="replyAll" />
        </DropdownMenuItem>
      )}
      {ctx.onQuote && text && (
        <DropdownMenuItem onClick={() => ctx.onQuote?.(m)}>
          <Trans>Reply with a quote</Trans>
        </DropdownMenuItem>
      )}
      {text && (
        <DropdownMenuItem onClick={copy}>
          <Trans>Copy</Trans>
        </DropdownMenuItem>
      )}
      {ctx.onForwardMail && m.kind === "message" && (
        <DropdownMenuItem onClick={() => ctx.onForwardMail?.(m)}>
          <Trans>Forward by e-mail…</Trans>
          <Keys name="forward" />
        </DropdownMenuItem>
      )}
      {ctx.onSplit && canStartSplit(m) && (
        <DropdownMenuItem onClick={() => ctx.onSplit?.(m)}>
          <Trans>Split from here…</Trans>
          <Keys name="split" />
        </DropdownMenuItem>
      )}
      {ctx.onForward && <Mates m={m} ctx={ctx} />}
      {letter?.recipients && m.email && (
        <DropdownMenuItem onClick={letter.recipients.toggle}>
          {letter.recipients.open ? <Trans>Hide recipients</Trans> : <Trans>Show recipients</Trans>}
        </DropdownMenuItem>
      )}
      {letter && <LetterItems m={m} {...letter} />}
      {ctx.canRemove?.(m) && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => ctx.onRemove?.(m)}>
            <Trans>Remove</Trans>
            <DropdownMenuShortcut>Del</DropdownMenuShortcut>
          </DropdownMenuItem>
        </>
      )}
    </>
  )
}
