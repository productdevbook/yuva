import { Trans, useLingui } from "@lingui/react/macro"

import { LinkButton } from "@/components/LinkButton"
import { Segments } from "@/components/SettingsBlocks"
import { SheetPage } from "@/components/SheetPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldTitle } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import { useDiscussion } from "@/features/discussions/queries"
import { useGo } from "@/features/public/useGo"
import { useMoveIdea, type Board } from "@/features/roadmap/queries"
import type { Discussion, IdeaStage } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatDate } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { toast } from "@/lib/toast"

const OPEN: IdeaStage[] = ["ideas", "planned", "in_progress", "shipped"]

function Body({ idea, boards, onClose }: { idea: Discussion; boards: Board[]; onClose: () => void }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const products = useProducts()
  const { at, go } = useGo()
  const move = useMoveIdea(idea.id)
  const board = boards.find((b) => b.id === idea.board_id)
  const inboxId = board?.inbox_id ?? idea.inbox_id
  const product = (inboxId && productOf(products, inboxId)?.inbox.name) || board?.name
  const linked = idea.linked_count ?? 0
  const to = (next: IdeaStage) => {
    const stage = text.stage[next]
    move.mutate(
      { stage: next },
      {
        onSuccess: () => {
          toast(t`Moved to ${stage}`)
          if (next === "shipped" && linked > 0) go(`/board/ideas/${idea.id}`, { offer: "reply" })
          else if (next === "closed") onClose()
        },
      }
    )
  }
  return (
    <SheetPage
      title={idea.title}
      onClose={onClose}
      footer={
        <>
          {idea.stage !== "closed" && (
            <Button variant="outline" disabled={move.isPending} onClick={() => to("closed")}>
              <Trans>Won't do</Trans>
            </Button>
          )}
          <span className="ms-auto flex gap-2">
            <LinkButton variant="outline" to={at(`/board/ideas/${idea.id}`)}>
              <Trans>Open the idea</Trans>
            </LinkButton>
            <Button onClick={onClose}>
              <Trans>OK</Trans>
            </Button>
          </span>
        </>
      }
    >
      <p className="text-[13px] text-ink-quiet">
        {[product, formatDate(idea.created_at, i18n.locale)].filter(Boolean).join(" · ")}
      </p>
      <Field>
        <FieldTitle>
          <Trans>Stage</Trans>
        </FieldTitle>
        <Segments<IdeaStage>
          label={t`Stage`}
          value={idea.stage ?? "ideas"}
          options={(idea.stage === "closed" ? [...OPEN, "closed" as const] : OPEN).map(
            (s) => [s, text.stage[s]] as const
          )}
          onChange={(s) => s !== idea.stage && !move.isPending && to(s)}
        />
        <FieldDescription>
          <Trans>Everyone who follows the idea hears when it moves.</Trans>
        </FieldDescription>
      </Field>
      <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 text-sm">
        <dt className="text-ink-quiet">
          <Trans>Votes</Trans>
        </dt>
        <dd className="text-end tabular-nums">{i18n.number(idea.votes)}</dd>
        <dt className="text-ink-quiet">
          <Trans>Linked feedback</Trans>
        </dt>
        <dd className="text-end tabular-nums">{i18n.number(linked)}</dd>
      </dl>
      <ErrorAlert error={move.error} />
    </SheetPage>
  )
}

export function IdeaDrawer({ id, boards, onClose }: { id: string; boards: Board[]; onClose: () => void }) {
  const idea = useDiscussion(id).data?.discussion
  if (!idea)
    return (
      <SheetPage title={<Skeleton className="h-5 w-48" />} onClose={onClose}>
        <Skeleton className="h-24" />
      </SheetPage>
    )
  return <Body idea={idea} boards={boards} onClose={onClose} />
}
