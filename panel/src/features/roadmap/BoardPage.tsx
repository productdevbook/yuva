import "@/features/roadmap/i18n"

import { Trans, useLingui } from "@lingui/react/macro"
import { MapIcon, PlusIcon } from "lucide-react"
import { useState } from "react"

import { Page } from "@/components/Page"
import { PanelDialog } from "@/components/PanelDialog"
import { Seg } from "@/components/Seg"
import { Button } from "@/components/ui/button"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { PageList } from "@/features/public/PageList"
import { PageSub } from "@/features/public/PageSub"
import { usePageMenu } from "@/features/public/usePageMenu"
import { usePublicPage } from "@/features/public/usePublicPage"
import { BoardBottom } from "@/features/roadmap/BoardBottom"
import { BoardSettings } from "@/features/roadmap/BoardSettings"
import { Columns } from "@/features/roadmap/Columns"
import { CreateBoard } from "@/features/roadmap/CreateBoard"
import { NewIdea } from "@/features/roadmap/NewIdea"
import { useBoards, useUpdateBoard, type Board } from "@/features/roadmap/queries"
import { Waiting } from "@/features/roadmap/Waiting"
import { useAddress } from "@/hooks/use-address"
import type { Inbox } from "@/lib/api"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"

function useExtras(boards: Board[]) {
  const { t, i18n } = useLingui()
  const { params } = useAddress()
  const [open, setOpen] = useState<"waiting" | "reach" | null>(null)
  const [searching, setSearching] = useState(false)
  const pending = boards.reduce((n, b) => n + b.counts.pending, 0)
  const waiting = i18n.number(pending)
  const items: PageAction[] = [
    { id: "ideas-find", label: t`Search and filter ideas`, run: () => setSearching((on) => !on) },
    {
      id: "ideas-waiting",
      label: pending ? t`Suggestions waiting for approval: ${waiting}` : t`Suggestions waiting for approval`,
      run: () => setOpen("waiting"),
    },
    { id: "ideas-reach", label: t`Feedback and reach`, run: () => setOpen("reach") },
  ]
  const close = () => setOpen(null)
  return {
    items,
    searching: searching || !!params.get("q") || !!params.get("stage"),
    dialogs:
      open === "waiting" ? (
        <PanelDialog
          title={<Trans>Suggestions waiting for approval</Trans>}
          onClose={close}
          className="sm:max-w-[640px]"
        >
          <Waiting boards={boards} />
          {pending === 0 && (
            <p className="y-q">
              <Trans>No suggestion is waiting.</Trans>
            </p>
          )}
        </PanelDialog>
      ) : open === "reach" ? (
        <PanelDialog title={<Trans>Feedback and reach</Trans>} onClose={close} className="sm:max-w-[640px]">
          <BoardBottom boards={boards} />
        </PanelDialog>
      ) : null,
  }
}

function Roadmap({
  boards: all,
  menu,
  notice,
  searching,
}: {
  boards: Board[]
  menu: React.ReactNode
  notice?: React.ReactNode
  searching: boolean
}) {
  const { t } = useLingui()
  const { params, set } = useAddress()
  const products = useProducts()
  const picked = all.find((b) => b.id === params.get("board"))
  const boards = picked ? [picked] : all
  const [writing, setWriting] = useState(false)
  const label = t`New idea`
  usePageActions({
    title: t`Roadmap`,
    actions: [{ id: "idea-new", label, keys: "c", run: () => setWriting(true) }],
  })
  const button = (
    <Button title={`${label} (c)`} onClick={() => setWriting(true)}>
      <PlusIcon aria-hidden className="y-i" size={16} />
      {label}
    </Button>
  )
  const some = boards.some((b) => Object.values(b.counts).some((n) => n > 0))
  const one = all.length === 1 ? all[0] : undefined
  return (
    <Page
      title={t`Roadmap`}
      sub={
        <PageSub name={one?.name} published={one?.public}>
          <Trans>The ideas customers vote for, and their order. They show on your public roadmap page.</Trans>
        </PageSub>
      }
      actions={
        <>
          {all.length > 1 && (
            <Seg<string>
              label={t`Product`}
              value={picked?.id ?? ""}
              options={[
                ["", t`All`],
                ...all.map((b): [string, string] => [b.id, productOf(products, b.inbox_id)?.inbox.name ?? b.name]),
              ]}
              onChange={(v) => set({ board: v })}
            />
          )}
          {some && button}
          {menu}
        </>
      }
      page="Roadmap"
    >
      {notice}
      <Columns boards={boards} create={button} tools={searching} />
      {writing && <NewIdea boards={boards} onClose={() => setWriting(false)} />}
    </Page>
  )
}

function OneBoard({ board }: { board: Board }) {
  const { t } = useLingui()
  const { set } = useAddress()
  const { canManage } = useSession()
  const extras = useExtras([board])
  const menu = usePageMenu({
    title: t`Roadmap`,
    page: board,
    save: useUpdateBoard(board.id),
    extra: [
      ...extras.items,
      ...(canManage ? [{ id: "board-settings", label: t`Settings`, run: () => set({ tab: "settings" }) }] : []),
    ],
  })
  return (
    <>
      <Roadmap boards={[board]} menu={menu.menu} notice={menu.rest} searching={extras.searching} />
      {extras.dialogs}
    </>
  )
}

function ManyBoards({ boards, missing }: { boards: Board[]; missing: Inbox[] }) {
  const { t } = useLingui()
  const [creating, setCreating] = useState(false)
  const extras = useExtras(boards)
  usePageActions({ title: t`Roadmap`, actions: extras.items })
  return (
    <>
      <Roadmap
        boards={boards}
        searching={extras.searching}
        menu={
          <ActionMenu
            keys
            groups={[
              extras.items,
              missing.length > 0 ? [{ id: "board-create", label: t`Create board`, run: () => setCreating(true) }] : [],
            ]}
          />
        }
      />
      {extras.dialogs}
      {creating && <CreateBoard inboxes={missing} onClose={() => setCreating(false)} />}
    </>
  )
}

export function BoardPage() {
  const { t } = useLingui()
  const { params, set } = useAddress()
  const { canManage } = useSession()
  const boards = useBoards()
  const { pages, current, missing } = usePublicPage(boards.data)
  if (current) {
    if (params.get("tab") === "settings" && canManage)
      return <BoardSettings key={current.id} board={current} onBack={() => set({ tab: "" })} />
    return <OneBoard key={current.id} board={current} />
  }
  if (pages.length > 0) return <ManyBoards boards={pages} missing={missing} />
  return (
    <PageList
      title={t`Roadmap`}
      icon={<MapIcon />}
      text={<Trans>Show what you plan, let customers vote, and tell them when it ships.</Trans>}
      create={t`Create board`}
      query={boards}
      pages={pages}
      missing={missing}
      dialog={(inboxes, onClose) => <CreateBoard inboxes={inboxes} onClose={onClose} />}
    />
  )
}
