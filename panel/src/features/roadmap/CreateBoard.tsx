import { Trans, useLingui } from "@lingui/react/macro"
import { MessageSquareIcon } from "lucide-react"
import { useState } from "react"

import { LinkButton } from "@/components/LinkButton"
import { PickSelect } from "@/components/PickSelect"
import { LinkField } from "@/features/linking/LinkForm"
import { CreatePage } from "@/features/public/CreatePage"
import { Notice } from "@/features/public/Notice"
import { useCreateBoard } from "@/features/roadmap/queries"
import type { Inbox } from "@/lib/api"
import { toast } from "@/lib/toast"
import { useChannelMap } from "@/lib/workspace"

export function CreateBoard({ inboxes, onClose }: { inboxes: Inbox[]; onClose: () => void }) {
  const { t } = useLingui()
  const create = useCreateBoard()
  const channels = useChannelMap()
  const [picked, setPicked] = useState("")
  const chatsOf = (inboxId: string) => [...channels.values()].filter((c) => c.kind === "chat" && c.inbox_id === inboxId)
  const chatOf = (inboxId: string) => {
    const chats = chatsOf(inboxId)
    return chats.find((c) => c.id === picked)?.id ?? chats[0]?.id ?? ""
  }
  return (
    <CreatePage
      title={<Trans>Create board</Trans>}
      description={<Trans>Ideas, votes and stages, with the feedback behind each idea. Nothing is public yet.</Trans>}
      inboxes={inboxes}
      busy={create.isPending}
      error={create.error}
      ready={(inboxId) => !!chatOf(inboxId)}
      extra={(inboxId) => {
        const chats = chatsOf(inboxId)
        if (chats.length === 0)
          return (
            <Notice
              icon={<MessageSquareIcon />}
              actions={
                <LinkButton variant="outline" size="sm" to={`/setup/${inboxId}/add/chat`}>
                  <Trans>Add a web chat channel</Trans>
                </LinkButton>
              }
            >
              <Trans>The public board embeds the product’s web chat, and it has none yet.</Trans>
            </Notice>
          )
        return (
          chats.length > 1 && (
            <LinkField id="board-chat" label={<Trans>Chat channel</Trans>}>
              <PickSelect
                id="board-chat"
                value={chatOf(inboxId)}
                options={chats.map((c) => [c.id, c.name])}
                onChange={setPicked}
              />
            </LinkField>
          )
        )
      }}
      onCreate={(page) =>
        create.mutate(
          { ...page, channel_id: chatOf(page.inbox_id) },
          {
            onSuccess: () => {
              toast(t`Board created`)
              onClose()
            },
          }
        )
      }
      onClose={onClose}
    />
  )
}
