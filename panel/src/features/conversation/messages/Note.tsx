import { Trans } from "@lingui/react/macro"
import { LockIcon } from "lucide-react"

import type { ThreadContext } from "@/features/conversation/messages/context"
import { Files } from "@/features/conversation/messages/Files"
import { MessageMenu } from "@/features/conversation/messages/MessageMenu"
import { AiMark, Highlight, Time, useWho } from "@/features/conversation/messages/parts"
import { Said } from "@/features/conversation/messages/Said"
import type { Message } from "@/lib/api"
import { memberName } from "@/lib/workspace"

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function Text({ m, ctx }: { m: Message; ctx: ThreadContext }) {
  const query = ctx.find?.query
  const names = (m.mentions ?? [])
    .flatMap((id) => ctx.members.get(id) ?? [])
    .map(memberName)
    .toSorted((a, b) => b.length - a.length)
  if (names.length === 0) return <Highlight text={m.body} query={query} />
  const missing = names.filter((n) => !m.body.includes(`@${n}`)).join(", ")
  return (
    <>
      {m.body
        .split(new RegExp(`(@(?:${names.map(escapeRe).join("|")}))`))
        .map((part, i) => (i % 2 === 1 ? <b key={i}>{part}</b> : <Highlight key={i} text={part} query={query} />))}
      {missing && (
        <span className="block text-muted-foreground">
          <Trans>Mentions: {missing}</Trans>
        </span>
      )}
    </>
  )
}

export function Note({ m, ctx, name }: { m: Message; ctx: ThreadContext; name: string }) {
  const who = useWho(m, ctx, name)
  return (
    <Said
      id={m.id}
      team
      tint="note"
      who={who}
      mark={<AiMark m={m} />}
      label={
        <span className="flex items-center gap-1 text-warn">
          <LockIcon aria-hidden className="size-3" />
          <Trans>only your team sees this</Trans>
        </span>
      }
      time={<Time iso={m.created_at} />}
      menu={<MessageMenu m={m} ctx={ctx} />}
      found={ctx.find?.current === m.id}
      text={m.body && <Text m={m} ctx={ctx} />}
    >
      <Files items={m.attachments} />
    </Said>
  )
}
