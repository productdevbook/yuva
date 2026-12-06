import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { PickSelect } from "@/components/PickSelect"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { useCreateIdea, type Board } from "@/features/roadmap/queries"
import { toast } from "@/lib/toast"

export function NewIdea({ boards, onClose }: { boards: Board[]; onClose: () => void }) {
  const { t } = useLingui()
  const create = useCreateIdea()
  const [boardId, setBoardId] = useState(boards[0]?.id ?? "")
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  return (
    <LinkForm
      title={<Trans>New idea</Trans>}
      description={<Trans>Customers read it on the public board and vote for it.</Trans>}
      submit={<Trans>Add idea</Trans>}
      busy={create.isPending}
      ready={!!boardId && title.trim().length >= 3 && !!body.trim()}
      error={create.error}
      onSubmit={() =>
        create.mutate(
          { board_id: boardId, title: title.trim(), body: body.trim() },
          {
            onSuccess: () => {
              toast(t`Idea added`)
              onClose()
            },
          }
        )
      }
      onClose={onClose}
    >
      {boards.length > 1 && (
        <LinkField id="idea-board" label={<Trans>Product</Trans>}>
          <PickSelect
            id="idea-board"
            value={boardId}
            options={boards.map((b) => [b.id, b.name])}
            onChange={setBoardId}
          />
        </LinkField>
      )}
      <LinkField id="idea-title" label={<Trans>Title</Trans>}>
        <Input id="idea-title" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
      </LinkField>
      <LinkField id="idea-body" label={<Trans>Description</Trans>} hint={<Trans>Markdown works.</Trans>}>
        <Textarea
          id="idea-body"
          maxLength={20000}
          className="max-h-64"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </LinkField>
    </LinkForm>
  )
}
