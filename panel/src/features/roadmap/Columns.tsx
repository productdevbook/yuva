import { DndContext, MouseSensor, useDroppable, useSensor, useSensors } from "@dnd-kit/core"
import { Trans, useLingui } from "@lingui/react/macro"
import { LightbulbIcon } from "lucide-react"
import { useRef } from "react"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { ListEmpty, ListFrame, ListSearch } from "@/components/List"
import { RowSkeletons } from "@/components/RowSkeletons"
import { ItemGroup } from "@/components/ui/item"
import { MoreButton } from "@/features/inbox/MoreButton"
import { ANY, ListFilter, type FilterField } from "@/features/public/ListFilter"
import { IdeaCard } from "@/features/roadmap/IdeaCard"
import { IdeaDrawer } from "@/features/roadmap/IdeaDrawer"
import { useDrawer } from "@/features/public/useDrawer"
import { ideasIn, useIdeas, type Board, type Ideas } from "@/features/roadmap/queries"
import { MOVE_KEYS, useMove } from "@/features/roadmap/useMove"
import { useAddress } from "@/hooks/use-address"
import { useDebounced } from "@/hooks/use-debounced"
import { useRows } from "@/hooks/use-rows"
import type { IdeaStage } from "@/lib/api"
import { IDEA_STAGES, useEnumText } from "@/lib/enums"
import { usePageActions } from "@/lib/pageActions"
import { cn } from "@/lib/utils"

function Column({
  stage,
  count,
  list,
  wide,
  empty,
  children,
}: {
  stage: IdeaStage
  count: number
  list: Ideas
  wide: boolean
  empty: boolean
  children: React.ReactNode
}) {
  const text = useEnumText()
  const { i18n } = useLingui()
  const { setNodeRef, isOver } = useDroppable({ id: stage })
  return (
    <section
      ref={setNodeRef}
      aria-label={text.stage[stage]}
      className={cn(
        "flex min-w-0 flex-col gap-2 rounded-xl border bg-background p-2",
        isOver && "border-brand bg-brand-tint",
        wide && "max-w-2xl"
      )}
    >
      <h2 className="flex items-center justify-between gap-2 px-2 py-1 text-sm leading-5 font-semibold">
        {text.stage[stage]}
        <span className="font-normal text-ink-quiet tabular-nums">{i18n.number(count)}</span>
      </h2>
      {list.isPending ? (
        <RowSkeletons count={3} />
      ) : empty ? (
        <p className="p-2 text-[13px] text-ink-quiet">
          <Trans>None for this product.</Trans>
        </p>
      ) : (
        <ItemGroup className="gap-2!">{children}</ItemGroup>
      )}
      <MoreButton query={list} />
    </section>
  )
}

export function Columns({ boards, create }: { boards: Board[]; create: React.ReactNode }) {
  const { t } = useLingui()
  const text = useEnumText()
  const { params, set } = useAddress()
  const drawer = useDrawer("idea")
  const move = useMove()
  const input = useRef<HTMLInputElement>(null)
  const only = IDEA_STAGES.find((s) => s === params.get("stage"))
  const q = params.get("q") ?? ""
  const query = {
    board_id: boards.length === 1 ? boards[0].id : undefined,
    state: "published" as const,
    q: useDebounced(q.trim(), 250) || undefined,
  }
  const lists: Record<IdeaStage, Ideas> = {
    ideas: useIdeas({ ...query, stage: "ideas" }),
    planned: useIdeas({ ...query, stage: "planned" }),
    in_progress: useIdeas({ ...query, stage: "in_progress" }),
    shipped: useIdeas({ ...query, stage: "shipped" }),
    closed: useIdeas({ ...query, stage: "closed" }),
  }
  const total = (s: IdeaStage) => boards.reduce((n, b) => n + b.counts[s], 0)
  const stages = only ? [only] : IDEA_STAGES.filter((s) => s !== "closed" || total(s) > 0)
  const rows = stages.flatMap((s) => ideasIn(lists[s], boards))
  const to = (idea: { id: string }) => drawer.to(idea.id)
  const title = t`Roadmap`
  const list = useRows({ title, rows, to, scope: `${only}|${q}` })
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }))
  const atCursor = (run: (idea: (typeof rows)[number]) => void) => () => {
    const idea = rows.find((d) => d.id === list.cursorId)
    if (idea) run(idea)
  }
  const search = t`Search ideas`
  usePageActions({
    title,
    actions: [
      { id: "ideas-search", label: search, run: () => input.current?.focus() },
      {
        id: "idea-move",
        label: t`Move the idea to a stage`,
        keys: MOVE_KEYS.move,
        run: atCursor((d) => move.start(d, d.stage ?? "ideas")),
      },
      {
        id: "idea-forward",
        label: t`Move the idea to the next stage`,
        keys: MOVE_KEYS.forward,
        run: atCursor((d) => move.shift(d, 1)),
      },
      {
        id: "idea-back",
        label: t`Move the idea to the previous stage`,
        keys: MOVE_KEYS.back,
        run: atCursor((d) => move.shift(d, -1)),
      },
    ],
  })
  const fields: FilterField[] = [
    {
      key: "stage",
      label: t`Stage`,
      value: only ?? ANY,
      options: [[ANY, t`All stages`], ...IDEA_STAGES.map((s): [string, string] => [s, text.stage[s]])],
      onChange: (v) => set({ stage: v === ANY ? "" : v }),
    },
  ]
  const pending = stages.some((s) => lists[s].isPending)
  const error = stages.map((s) => lists[s].error).find(Boolean)
  const blank = !pending && !error && rows.length === 0
  if (blank && !only && !query.q && !q)
    return (
      <EmptyPage
        icon={<LightbulbIcon />}
        title={<Trans>No ideas yet</Trans>}
        text={<Trans>Write what you might build. Customers vote, and you tell them when it ships.</Trans>}
        action={create}
      />
    )
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <ListSearch input={input} label={search} value={q} onChange={(v) => set({ q: v })} onKey={list.onKey} />
        <ListFilter fields={fields} />
      </div>
      <ErrorAlert error={error} />
      {blank ? (
        <ListFrame>
          <ListEmpty title={<Trans>No idea matches.</Trans>} />
        </ListFrame>
      ) : (
        <>
          <DndContext
            sensors={sensors}
            onDragEnd={({ active, over }) => {
              const idea = rows.find((d) => d.id === active.id)
              if (idea && over && over.id !== idea.stage) move.start(idea, over.id as IdeaStage)
            }}
          >
            <div
              className={cn(
                "grid items-start gap-4",
                !only && "md:grid-cols-2 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none"
              )}
            >
              {stages.map((s) => (
                <Column
                  key={s}
                  stage={s}
                  count={total(s)}
                  list={lists[s]}
                  wide={!!only}
                  empty={ideasIn(lists[s], boards).length === 0}
                >
                  {ideasIn(lists[s], boards).map((d) => (
                    <IdeaCard
                      key={d.id}
                      idea={d}
                      to={to(d)}
                      cursor={list.cursorId === d.id}
                      inboxId={boards.length > 1 ? d.inbox_id : undefined}
                      onMove={(stage) => move.start(d, stage)}
                    />
                  ))}
                </Column>
              ))}
            </div>
          </DndContext>
        </>
      )}
      {move.dialog}
      {drawer.id && <IdeaDrawer key={drawer.id} id={drawer.id} boards={boards} onClose={drawer.close} />}
    </>
  )
}
