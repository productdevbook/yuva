import { Trans, useLingui } from "@lingui/react/macro"

import { useInboxChannels } from "@/features/broadcasts/listQueries"
import { DeletePart } from "@/features/public/DeletePart"
import { OwnDomain } from "@/features/public/OwnDomain"
import { PublicAddress } from "@/features/public/PublicAddress"
import { SettingsForm, useCommonFields } from "@/features/public/SettingsForm"
import { SettingsFrame } from "@/features/public/SettingsFrame"
import { usePropertyOptions } from "@/features/public/usePropertyOptions"
import { useDeleteBoard, useUpdateBoard, type Board } from "@/features/roadmap/queries"
import { toast } from "@/lib/toast"

export function BoardSettings({ board, onBack }: { board: Board; onBack: () => void }) {
  const { t } = useLingui()
  const common = useCommonFields()
  const save = useUpdateBoard(board.id)
  const domain = useUpdateBoard(board.id)
  const remove = useDeleteBoard(board.id)
  const chats = (useInboxChannels(board.inbox_id).data ?? []).filter((c) => c.kind === "chat")
  const properties = usePropertyOptions()
  return (
    <SettingsFrame title={t`Roadmap settings`} from={t`Roadmap`} onBack={onBack}>
      <SettingsForm
        page={board}
        save={save}
        fields={[
          common.name,
          common.description,
          common.slug,
          {
            key: "suggestions",
            kind: "select",
            required: true,
            label: <Trans>Suggestions from readers</Trans>,
            hint: <Trans>Votes and replies work either way. Authors marked as spam always wait.</Trans>,
            options: [
              ["moderated", t`Published after you approve the author once`],
              ["open", t`Published at once`],
              ["off", t`Off`],
            ],
          },
          {
            key: "channel_id",
            kind: "select",
            required: true,
            label: <Trans>Chat channel</Trans>,
            hint: <Trans>The public board embeds this chat, and ideas your team starts are filed on it.</Trans>,
            options: chats.map((c) => [c.id, c.name]),
          },
          ...properties,
        ]}
      />
      <PublicAddress url={board.url} published={board.published} />
      <OwnDomain page={board} example="roadmap.example.com" save={domain} />
      <DeletePart
        name={board.name}
        text={
          <Trans>
            Deletes the board with its ideas, votes, replies and stage history. Linked feedback stays, and its progress
            too. The public address stops working.
          </Trans>
        }
        label={<Trans>Delete board</Trans>}
        error={remove.error}
        busy={remove.isPending}
        onDelete={() =>
          remove.mutate(undefined, {
            onSuccess: () => {
              toast(t`Board deleted`)
              onBack()
            },
          })
        }
      />
    </SettingsFrame>
  )
}
