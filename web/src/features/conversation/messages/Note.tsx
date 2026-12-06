import { Trans } from "@lingui/react/macro"

import { Attachments } from "@/features/conversation/messages/Attachments"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { Highlight } from "@/features/conversation/messages/Highlight"
import { MessageMenu } from "@/features/conversation/messages/MessageMenu"
import { hitClass, textClass, Time, useWho, Who } from "@/features/conversation/messages/parts"
import type { Message } from "@/lib/api"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

export const noteClass = "group/message -mx-3 my-3 rounded-lg bg-note px-3 py-2.5 outline-none"

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function NoteBody({ m, ctx }: { m: Message; ctx: ThreadContext }) {
  const me = useSession().membership.member_id
  const people = (m.mentions ?? []).flatMap((id) => {
    const x = ctx.members.get(id)
    return x ? [{ id, name: x.name || x.email }] : []
  })
  if (people.length === 0) return <Highlight text={m.body} query={ctx.find?.query} />
  const sorted = people.toSorted((a, b) => b.name.length - a.name.length)
  const re = new RegExp(`@(${sorted.map((p) => escapeRe(p.name)).join("|")})`, "g")
  const parts: React.ReactNode[] = []
  let last = 0
  for (const hit of m.body.matchAll(re)) {
    const who = sorted.find((p) => p.name === hit[1])!
    parts.push(<Highlight key={`t${last}`} text={m.body.slice(last, hit.index)} query={ctx.find?.query} />)
    parts.push(
      <span
        key={hit.index}
        className={cn("font-medium", who.id === me ? "text-brand" : "text-note-ink")}
        data-testid="mention"
      >
        {hit[0]}
      </span>
    )
    last = hit.index + hit[0].length
  }
  parts.push(<Highlight key={`t${last}`} text={m.body.slice(last)} query={ctx.find?.query} />)
  const missing = people.filter((p) => !m.body.includes(`@${p.name}`))
  const names = missing.map((p) => p.name).join(", ")
  return (
    <>
      {parts}
      {missing.length > 0 && (
        <span className="mt-1 block text-caption text-note-ink">
          <Trans>Mentions: {names}</Trans>
        </span>
      )}
    </>
  )
}

export function Note({ m, ctx, name }: { m: Message; ctx: ThreadContext; name: string }) {
  const who = useWho(m, ctx, name)
  return (
    <article tabIndex={-1} className={noteClass} data-testid="note" data-message-id={m.id}>
      <header className="flex min-w-0 items-center gap-2">
        <Who>{who}</Who>
        <span className="shrink-0 text-caption text-note-ink">
          <Trans>Note for the team</Trans>
        </span>
        <Time iso={m.created_at} />
        <span className="flex-1" />
        <MessageMenu m={m} ctx={{ ...ctx, onReply: undefined }} />
      </header>
      {m.body && (
        <div className={cn(textClass, ctx.find?.current === m.id && hitClass)} dir="auto">
          <NoteBody m={m} ctx={ctx} />
        </div>
      )}
      <div className="mt-2 empty:hidden">
        <Attachments items={m.attachments} />
      </div>
    </article>
  )
}
