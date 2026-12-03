import { Trans, useLingui } from "@lingui/react/macro"
import { FolderIcon, MailIcon, PenSquareIcon } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { Link, Navigate, useLocation, useNavigate } from "react-router"

import { useShell } from "@/app/shell"
import { useDetailsPanel } from "@/components/common/PropertiesPanel"
import { autoOpen, useAutoOpened } from "@/components/common/autoOpen"
import { DetailLayout } from "@/components/common/DetailLayout"
import { EmptyView } from "@/components/common/EmptyView"
import { ListDetail } from "@/components/common/ListDetail"
import { PreviewBar } from "@/components/common/PreviewBar"
import { MAIL_KEYS } from "@/components/common/ShortcutSheet"
import { PageHeader, ShortcutTip } from "@/components/shell/PageHeader"
import { ViewTabs, type ViewTab } from "@/components/shell/ViewTabs"
import { Button } from "@/components/ui/button"
import { mailPath, useFolderLabels, useFolders, useMailInboxes, useMailRoute } from "@/features/mail/folders"
import { Compose } from "@/features/mail/Compose"
import { COMPOSE_EVENT } from "@/features/mail/compose"
import { MailDrafts } from "@/features/mail/MailDrafts"
import { MailList } from "@/features/mail/MailList"
import { MailNav } from "@/features/mail/MailNav"
import { MailThread } from "@/features/mail/MailThread"
import { useMailCounts } from "@/features/mail/queries"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { useIsPhone } from "@/hooks/use-media-query"
import type { DraftItem } from "@/lib/api"
import { useViewing } from "@/lib/realtime"
import { useSession } from "@/lib/session"

function NoMailAdd() {
  const { canManage } = useSession()
  return (
    <Button
      variant="ink"
      size="action"
      render={<Link to={canManage ? "/setup/new" : "/setup/mail"} state={{ back: "/mail" }} />}
      data-testid="mail-none-add"
    >
      {canManage ? <Trans>Add an inbox</Trans> : <Trans>Create your own mailbox</Trans>}
    </Button>
  )
}

function NoMailInboxesPage() {
  const { t } = useLingui()
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid="mail">
      <PageHeader title={t`Team mail`} />
      <EmptyView
        look="hero"
        className="flex-1"
        icon={<MailIcon aria-hidden className="size-6.5 text-faint" />}
        testId="mail-none"
        title={<Trans>No team mail yet</Trans>}
        text={
          <Trans>
            A team mail inbox keeps the mail of a shared address, like hello@ or billing@, away from customer support.
          </Trans>
        }
        action={<NoMailAdd />}
      />
    </div>
  )
}

export function MailPage() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const location = useLocation()
  const { pathname, search } = location
  const phone = useIsPhone()
  const { openShortcuts } = useShell()
  const inboxes = useMailInboxes()
  const counts = useMailCounts()
  const { box, folder, id } = useMailRoute()
  const folders = useFolders()
  const labels = useFolderLabels()
  const [pager, setPager] = useState<HTMLElement | null>(null)
  const [searchSlot, setSearchSlot] = useState<HTMLElement | null>(null)
  const [picked, setPicked] = useState(0)
  const [rowCount, setRowCount] = useState<number | null>(null)
  const { wide, open: panel, set: setPanel } = useDetailsPanel(id)
  const navOpen = new URLSearchParams(search).has("folders")
  const listPath = mailPath(box, folder)
  const open = useCallback(
    (next: string, editDraft?: string) =>
      navigate(mailPath(box, folder, next), editDraft ? { state: { editDraft } } : undefined),
    [navigate, box, folder]
  )
  const openRow = useCallback(
    (next: string, auto?: boolean) => navigate(mailPath(box, folder, next), auto ? autoOpen : undefined),
    [navigate, box, folder]
  )
  const linkTo = useCallback((next: string) => mailPath(box, folder, next), [box, folder])
  const leave = useCallback(() => navigate(mailPath(box, folder), { state: { browse: true } }), [navigate, box, folder])
  const onSelecting = useCallback((n: number) => setPicked(n), [])
  const autoOpened = useAutoOpened()
  useViewing(autoOpened ? undefined : (id ?? undefined))
  const [composing, setComposing] = useState<{ draft?: DraftItem } | null>(null)
  useEffect(() => {
    const on = () => setComposing({})
    window.addEventListener(COMPOSE_EVENT, on)
    return () => window.removeEventListener(COMPOSE_EVENT, on)
  }, [])
  useHotkeys(id ? { Escape: leave } : navOpen ? { Escape: () => navigate(pathname) } : {}, !composing && picked === 0)

  const canonical = mailPath(box, folders.includes(folder) ? folder : "inbox", id ?? undefined)
  if (inboxes.length === 0) return <NoMailInboxesPage />
  if (pathname !== canonical) return <Navigate to={`${canonical}${search}`} replace />

  const compose = () => setComposing({})
  if (composing)
    return (
      <Compose
        key={composing.draft?.draft.id}
        box={box}
        draft={composing.draft}
        onClose={() => setComposing(null)}
        backLabel={labels[folder]}
      />
    )

  const state = location.state as { editDraft?: string; browse?: boolean } | null
  const auto = !phone && !state?.browse && folder !== "drafts"
  const mailbox = inboxes.find((i) => i.id === box)
  const folderLabel = labels[folder]
  const foldersLabel = t`Folders`
  const tabs: ViewTab[] = [
    { key: "all", label: t`All mail`, to: mailPath("all", folder), count: counts?.all, testId: "mail-tab-all" },
    ...inboxes.map((i) => ({
      key: i.id,
      label: i.name,
      to: mailPath(i.id, folder),
      count: counts?.inboxes.find((c) => c.id === i.id)?.count,
      testId: "mail-tab-box",
    })),
  ]
  const header = (
    <>
      <PageHeader
        size="pane"
        lead={
          <ShortcutTip label={foldersLabel}>
            <Button
              variant="ghost"
              size="icon-bar"
              render={<Link to={navOpen ? pathname : `${pathname}?folders=1`} />}
              aria-label={foldersLabel}
              aria-pressed={navOpen}
              className="-ms-1 shrink-0 aria-pressed:bg-muted aria-pressed:text-foreground wide:hidden"
              data-testid="mail-folders"
            >
              <FolderIcon aria-hidden />
            </Button>
          </ShortcutTip>
        }
        title={folderLabel}
        primary={{
          label: t`New mail`,
          icon: PenSquareIcon,
          onClick: compose,
          shortcut: MAIL_KEYS.compose,
          testId: "mail-compose",
        }}
      />
      <ViewTabs tabs={tabs} current={box} label={t`Mailboxes`}>
        <div ref={setSearchSlot} className="flex items-center" title={mailbox?.mailbox?.addresses[0]} />
      </ViewTabs>
    </>
  )
  const list =
    folder === "drafts" ? (
      <MailDrafts
        box={box}
        currentId={id}
        onOpen={open}
        onCompose={(draft) => setComposing({ draft })}
        active={picked === 0}
      />
    ) : (
      <MailList
        box={box}
        folder={folder}
        currentId={id}
        onOpen={openRow}
        linkTo={linkTo}
        active
        pagerSlot={pager}
        searchSlot={searchSlot}
        place={folderLabel}
        onSelecting={onSelecting}
        autoOpen={auto}
        onRows={setRowCount}
      />
    )
  const detailHeader = phone ? undefined : (
    <PreviewBar
      pager={<div ref={setPager} className="flex items-center" />}
      onShortcuts={openShortcuts}
      details={{ open: panel, onToggle: () => setPanel(!panel) }}
      testId="detail-header"
    />
  )
  const editDraft = state?.editDraft
  const detail = id && (
    <DetailLayout fill pane header={detailHeader} testId="mail-detail">
      <MailThread
        key={id}
        id={id}
        onLeave={leave}
        openDraft={editDraft}
        box={box}
        folder={folder}
        panel={panel}
        inlinePanel={wide}
        onPanel={setPanel}
        panelToggle={phone}
        keys={picked === 0}
      />
    </DetailLayout>
  )
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid="mail">
      <ListDetail
        size="queue"
        open={!!id}
        back={{ label: folderLabel, to: listPath }}
        nav={<MailNav box={box} folder={folder} />}
        navOpen={navOpen}
        navBack={{ label: folderLabel, to: listPath }}
        navLabel={t`Team mail`}
        testId="mail-panes"
        list={
          <>
            {header}
            {list}
          </>
        }
        detail={detail}
        listEmpty={folder !== "drafts" && rowCount === 0}
        empty={
          !auto && (
            <EmptyView
              look="hero"
              className="flex-1"
              icon={<MailIcon aria-hidden className="size-6.5 text-faint" />}
              title={t`No mail open`}
              text={t`Pick a mail from the list, or move with j and k and open it with Enter.`}
              testId="detail-empty"
            />
          )
        }
      />
    </div>
  )
}
