import "@/features/roadmap/i18n"
import { Trans, useLingui } from "@lingui/react/macro"
import { ArrowUpRightIcon, ChevronDownIcon, GlobeIcon, KanbanIcon, PlusIcon, SettingsIcon } from "lucide-react"
import { useState } from "react"
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router"

import { ErrorLine } from "@/components/common"
import { PaneBack } from "@/components/common/Column"
import { DetailLayout } from "@/components/common/DetailLayout"
import { useAuthorName } from "@/components/common/DiscussionAuthor"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { MoreMenu } from "@/components/common/MoreMenu"
import { EmptyView } from "@/components/common/EmptyView"
import { PropertiesPanel, PropertyGroup, PropertyRow } from "@/components/common/PropertiesPanel"
import { ROADMAP_KEYS } from "@/components/common/shortcuts"
import { formatDateTime, IDEA_STAGES, useEnumText } from "@/components/common/text"
import { PageHeader } from "@/components/shell/PageHeader"
import { PlaceFrame } from "@/components/shell/PlaceFrame"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { useDiscussion } from "@/features/docs/discussions/queries"
import { useProductInbox } from "@/lib/products"
import { Board } from "@/features/roadmap/Board"
import { CreateBoardDialog } from "@/features/roadmap/CreateBoardDialog"
import { IdeaPane } from "@/features/roadmap/IdeaPane"
import { NewIdeaForm } from "@/features/roadmap/NewIdeaForm"
import { boardLink, boardOfInbox, ideaLink, useBoards, useUpdateBoard } from "@/features/roadmap/queries"
import { StageList, stageTo } from "@/features/roadmap/RoadmapFrame"
import { STAGE_DOT } from "@/features/roadmap/stages"
import { Settings } from "@/features/roadmap/Settings"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { Discussion, IdeaStage, Inbox, RoadmapBoard } from "@/lib/api"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { isSupport, useInboxes } from "@/lib/workspace"

type Tab = "board" | "settings"

function IdeaInfo({ board, ideaId }: { board: RoadmapBoard; ideaId: string }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const idea = useDiscussion(ideaId).data?.discussion
  const authorName = useAuthorName()
  const fmt = new Intl.NumberFormat(i18n.locale)
  if (!idea) return null
  return (
    <PropertiesPanel label={t`Details`} look="ruled" docked={false}>
      <PropertyGroup title={t`Idea`}>
        {idea.stage && (
          <PropertyRow
            label={t`Stage`}
            icon={<span aria-hidden className={cn("size-1.75 shrink-0 rounded-full", STAGE_DOT[idea.stage])} />}
            value={text.stage[idea.stage]}
          />
        )}
        <PropertyRow label={t`Votes`} value={fmt.format(idea.votes)} />
        <PropertyRow label={t`Feedback`} value={fmt.format(idea.linked_count ?? 0)} />
        <PropertyRow label={t`Board`} value={board.name} to={boardLink(board.id)} />
        <PropertyRow label={t`Visibility`} value={board.public ? t`Public` : t`Private`} />
        <PropertyRow label={t`From`} value={authorName(idea.author)} />
        <PropertyRow label={t`Created`} value={formatDateTime(idea.created_at, i18n.locale)} />
      </PropertyGroup>
    </PropertiesPanel>
  )
}

export function RoadmapPage() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { canManage } = useSession()
  const [search] = useSearchParams()
  const [boardId = "", , ideaId] = (useParams()["*"] ?? "").split("/")
  const inboxId = useProductInbox()
  const inboxes = useInboxes().data ?? []
  const inboxById = new Map(inboxes.map((i) => [i.id, i]))
  const boards = useBoards()
  const text = useEnumText()
  const rawStage = search.get("stage") as IdeaStage | null
  const stage = rawStage && IDEA_STAGES.includes(rawStage) ? rawStage : undefined
  const [creating, setCreating] = useState<Inbox | null>(null)
  const [writing, setWriting] = useState(false)
  const [moving, setMoving] = useState<{ idea: Discussion; to: IdeaStage } | null>(null)
  const ideaTitle = useDiscussion(ideaId ?? "").data?.discussion.title ?? "…"

  const scoped = (boards.data ?? []).filter((b) => !inboxId || b.inbox_id === inboxId)
  const shown = (inboxId ? inboxes.filter((i) => i.id === inboxId) : inboxes).filter(isSupport)
  const missing = canManage && boards.data ? shown.filter((i) => !boardOfInbox(boards.data, i.id)) : []
  const firstMissing = missing[0]
  const urlBoard = boards.data?.find((b) => b.id === boardId)
  const own = inboxId || shown.length === 1 ? scoped[0] : undefined
  const tab: Tab = canManage && search.get("tab") === "settings" && scoped.length > 0 ? "settings" : "board"
  const all = tab === "board" && !own && (!urlBoard || search.get("scope") === "all")
  const selected = tab === "settings" ? (urlBoard ?? scoped[0]) : all ? undefined : (urlBoard ?? own)
  const patch = useUpdateBoard(selected?.id ?? "")
  const inView = selected ? [selected] : scoped
  const settable = canManage && (!!selected || scoped.length === 1)
  const showIdea = tab === "board" && !!ideaId && !!urlBoard
  const missingBoard = !!boardId && !boards.isPending && !urlBoard

  const togglePublic = (b: RoadmapBoard) => {
    if (patch.isPending) return
    patch.mutate({ public: !b.public })
  }
  const boardTab = all ? "/board" : boardLink(selected?.id ?? boardId)
  const settingsTab = boardLink(selected?.id ?? scoped[0]?.id ?? boardId, "settings")
  const busy = !!creating || writing || !!moving

  useHotkeys(
    {
      ...(firstMissing ? { [ROADMAP_KEYS.newBoard]: () => setCreating(firstMissing) } : {}),
      [ROADMAP_KEYS.board]: () => navigate(boardTab, { replace: true }),
      ...(settable ? { [ROADMAP_KEYS.settings]: () => navigate(settingsTab, { replace: true }) } : {}),
      ...(canManage && selected ? { [ROADMAP_KEYS.publicBoard]: () => togglePublic(selected) } : {}),
      ...(ideaId ? { Escape: () => navigate(all ? "/board" : boardLink(urlBoard?.id ?? boardId)) } : {}),
      ...(selected?.public && !ideaId
        ? { [ROADMAP_KEYS.openPage]: () => window.open(selected.url, "_blank", "noopener,noreferrer") }
        : {}),
      ...(scoped.length > 0 && !ideaId ? { [ROADMAP_KEYS.newIdea]: () => setWriting(true) } : {}),
    },
    !busy
  )

  const createDialog = creating && (
    <CreateBoardDialog
      inboxId={creating.id}
      inboxName={creating.name}
      onClose={() => setCreating(null)}
      onCreated={(b) => {
        setCreating(null)
        navigate(boardLink(b.id, "settings"))
      }}
    />
  )

  if (showIdea && urlBoard)
    return (
      <DetailLayout
        testId="roadmap-home"
        header={
          <PageHeader
            crumbs={[
              { label: t`Roadmap`, to: all ? "/board" : boardLink(urlBoard.id), testId: "top-back" },
              { label: ideaTitle },
            ]}
            testId="detail-header"
          />
        }
        panel={<IdeaInfo board={urlBoard} ideaId={ideaId} />}
      >
        <div data-testid="idea-pane">
          <IdeaPane board={urlBoard} ideaId={ideaId} all={search.get("scope") === "all"} key={ideaId} noBack />
        </div>
      </DetailLayout>
    )

  if (inboxId && urlBoard && urlBoard.inbox_id !== inboxId) return <Navigate to="/board" replace />

  const publicBoards = scoped.filter((b) => b.public)
  const stageCount = (s: IdeaStage) => inView.reduce((n, b) => n + b.counts[s], 0)
  const state =
    selected && !all ? (
      <span
        className="flex min-w-0 items-center gap-1.5 truncate text-caption text-muted-foreground"
        data-testid="board-state"
      >
        <span data-testid="board-visibility">{selected.public ? <Trans>Public</Trans> : <Trans>Private</Trans>}</span>
        {selected.public && (
          <>
            <span aria-hidden>·</span>
            <a
              href={selected.url}
              target="_blank"
              rel="noreferrer noopener"
              className="truncate hover:text-foreground hover:underline phone:hidden"
              dir="ltr"
              data-testid="board-url"
            >
              {selected.url.replace(/^https?:\/\//, "")}
            </a>
          </>
        )}
      </span>
    ) : undefined
  return (
    <PlaceFrame
      title={t`Roadmap`}
      width={tab === "board" && !stage ? "full" : "list"}
      testId="roadmap-home"
      headTestId="roadmap-head"
      tools={state}
      states={
        tab === "board" && scoped.length > 0
          ? {
              label: t`Stage`,
              current: stage ?? "",
              items: [
                { key: "", label: t`Every stage`, to: stageTo(all, selected?.id), testId: "board-stage-all" },
                ...IDEA_STAGES.map((x) => ({
                  key: x,
                  label: text.stage[x],
                  to: stageTo(all, selected?.id, x),
                  count: stageCount(x),
                  testId: `board-stage-${x}`,
                })),
              ],
            }
          : undefined
      }
      actions={
        <MoreMenu
          actions={[
            ...(scoped.length > 0 ? missing : []).map((i) => {
              const name = i.name
              return {
                key: `create-${i.id}`,
                label: <Trans>Create board for {name}</Trans>,
                icon: <PlusIcon aria-hidden />,
                shortcut: i.id === firstMissing?.id ? ROADMAP_KEYS.newBoard : undefined,
                onClick: () => setCreating(i),
                testId: "create-board-open",
              }
            }),
            ...(scoped.length > 0
              ? [
                  ...publicBoards.map((b) => ({
                    key: `open-${b.id}`,
                    label: publicBoards.length > 1 ? b.name : <Trans>View board</Trans>,
                    icon: <ArrowUpRightIcon aria-hidden className="rtl:-scale-x-100" />,
                    shortcut: b.id === selected?.id ? ROADMAP_KEYS.openPage : undefined,
                    href: b.url,
                    testId: "board-open-public-item",
                  })),
                  canManage &&
                    selected &&
                    !all && {
                      key: "public",
                      label: selected.public ? <Trans>Make private</Trans> : <Trans>Make public</Trans>,
                      icon: <GlobeIcon aria-hidden />,
                      shortcut: ROADMAP_KEYS.publicBoard,
                      disabled: patch.isPending,
                      onClick: () => togglePublic(selected),
                      separated: true,
                      testId: "board-toggle-public",
                    },
                  ...(canManage && !settable
                    ? scoped.map((b, i) => ({
                        key: `settings-${b.id}`,
                        label: t`${b.name} settings`,
                        icon: <SettingsIcon aria-hidden />,
                        onClick: () => navigate(boardLink(b.id, "settings")),
                        separated: i === 0,
                        testId: "board-tab-settings",
                      }))
                    : []),
                  settable &&
                    (tab === "settings"
                      ? {
                          key: "board",
                          label: <Trans>Board</Trans>,
                          icon: <KanbanIcon aria-hidden />,
                          shortcut: ROADMAP_KEYS.board,
                          onClick: () => navigate(boardTab),
                          separated: !selected || all,
                          testId: "board-tab-board",
                        }
                      : {
                          key: "settings",
                          label: <Trans>Settings</Trans>,
                          icon: <SettingsIcon aria-hidden />,
                          shortcut: ROADMAP_KEYS.settings,
                          onClick: () => navigate(settingsTab),
                          separated: !selected || all,
                          testId: "board-tab-settings",
                        }),
                ]
              : []),
          ]}
        />
      }
      primary={
        tab === "board" && scoped.length > 0 && !writing
          ? { label: t`New idea`, onClick: () => setWriting(true), testId: "new-idea" }
          : undefined
      }
    >
      {writing && (
        <div className="px-4 pt-3 phone:px-3">
          <NewIdeaForm
            boards={scoped}
            initialBoardId={selected?.id ?? urlBoard?.id}
            onClose={() => setWriting(false)}
          />
        </div>
      )}
      <ErrorLine error={patch.error} className="px-4 pt-3 phone:px-3" />
      {boards.isPending ? (
        <div aria-busy>
          <ListSkeleton rows={3} />
        </div>
      ) : boards.error ? (
        <EmptyView
          title={<ErrorLine error={boards.error} />}
          action={
            <Button variant="line" size="bar" onClick={() => void boards.refetch()}>
              <Trans>Try again</Trans>
            </Button>
          }
        />
      ) : missingBoard ? (
        <EmptyView title={<Trans>This board no longer exists or you cannot see it.</Trans>} />
      ) : scoped.length === 0 ? (
        <EmptyView
          title={firstMissing ? <Trans>No board yet</Trans> : <Trans>No board yet. Owners and admins create it.</Trans>}
          action={
            missing.length > 1 && (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ink" size="action" />} data-testid="create-board-menu">
                  <Trans>Create board</Trans>
                  <ChevronDownIcon aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent className="min-w-52">
                  {missing.map((i) => (
                    <DropdownMenuItem key={i.id} onClick={() => setCreating(i)} data-testid="create-board-open">
                      {i.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            )
          }
          primary={
            firstMissing && missing.length === 1
              ? { label: t`Create board`, onClick: () => setCreating(firstMissing), testId: "create-board-open" }
              : undefined
          }
        />
      ) : tab === "settings" && selected ? (
        <div className="px-4 pt-2 phone:px-3" data-testid="board-settings-page">
          <Settings board={selected} key={selected.id} />
        </div>
      ) : stage ? (
        <StageList boards={inView} stage={stage} all={all} inboxes={inboxById} active={!busy} />
      ) : (
        <div className="flex min-w-0 flex-col px-4 pb-4 phone:px-3">
          <Board
            boards={inView}
            all={all}
            moving={moving}
            onMoving={setMoving}
            flat
            onMoved={(idea, s) => {
              if (s === "shipped" && (idea.linked_count ?? 0) > 0 && idea.board_id)
                navigate(ideaLink(idea.board_id, idea.id, all), { state: { offerReply: true } })
            }}
          />
        </div>
      )}
      {createDialog}
    </PlaceFrame>
  )
}

export function IdeaRedirect() {
  const { t } = useLingui()
  const { ideaId = "" } = useParams()
  const idea = useDiscussion(ideaId)
  const d = idea.data?.discussion
  if (d?.board_id) return <Navigate to={ideaLink(d.board_id, d.id)} replace />
  return idea.isPending ? (
    <div className="flex-1 bg-background" />
  ) : (
    <div className="flex flex-1 flex-col bg-background p-6">
      <PaneBack to="/board" label={t`Board`} />
      <ErrorLine error={idea.error} />
    </div>
  )
}
