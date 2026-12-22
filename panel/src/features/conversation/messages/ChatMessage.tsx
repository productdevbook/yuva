import { Trans } from "@lingui/react/macro"

import { withoutCardLines } from "@/features/conversation/messages/ArticleCards"
import type { ThreadContext } from "@/features/conversation/messages/context"
import { Extras } from "@/features/conversation/messages/Extras"
import { MessageMenu } from "@/features/conversation/messages/MessageMenu"
import { AiMark, Highlight, Time, useWho } from "@/features/conversation/messages/parts"
import { Said } from "@/features/conversation/messages/Said"
import type { Message } from "@/lib/api"

export function ChatMessage({
  m,
  ctx,
  name,
  latest,
}: {
  m: Message
  ctx: ThreadContext
  name: string
  first: boolean
  latest: boolean
}) {
  const who = useWho(m, ctx, name)
  const team = m.direction === "out"
  const text = withoutCardLines(m.body, m.cards)
  const read = !!ctx.contactReadAt && Date.parse(m.created_at) <= Date.parse(ctx.contactReadAt)
  return (
    <Said
      id={m.id}
      team={team}
      who={who}
      mark={<AiMark m={m} />}
      time={<Time iso={m.created_at} />}
      menu={<MessageMenu m={m} ctx={ctx} />}
      found={ctx.find?.current === m.id}
      text={text && <Highlight text={text} query={ctx.find?.query} />}
      footer={latest && team && !m.delivery && (read ? <Trans>Read</Trans> : <Trans>Sent</Trans>)}
    >
      <Extras m={m} latest={latest} />
    </Said>
  )
}
