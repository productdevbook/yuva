import { Trans, useLingui } from "@lingui/react/macro"
import { ArchiveIcon, MailWarningIcon, PlusIcon } from "lucide-react"
import { lazy, Suspense, useState } from "react"
import { useNavigate, useParams } from "react-router"

import { BackButton } from "@/components/BackButton"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useBackAddress } from "@/features/broadcasts/BackToList"
import { useList, useSender } from "@/features/broadcasts/listQueries"
import { Growth } from "@/features/broadcasts/lists/Growth"
import { ListSettings, useListRemoval } from "@/features/broadcasts/lists/ListSettings"
import { SubscribeForm } from "@/features/broadcasts/lists/SubscribeForm"
import { Subscribers } from "@/features/broadcasts/lists/Subscribers"
import { PageTabs } from "@/features/broadcasts/PageTabs"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { useAddress } from "@/hooks/use-address"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { MailingList } from "@/lib/api"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { useSession } from "@/lib/session"

const Imports = lazy(() => import("@/features/broadcasts/lists/import/Imports").then((m) => ({ default: m.Imports })))
const AddSubscriber = lazy(() =>
  import("@/features/broadcasts/lists/AddSubscriber").then((m) => ({ default: m.AddSubscriber }))
)
const ExportDialog = lazy(() =>
  import("@/features/broadcasts/lists/ExportDialog").then((m) => ({ default: m.ExportDialog }))
)

type Tab = "subscribers" | "import" | "growth" | "form" | "settings"

function Notices({
  list,
  onSettings,
  onRestore,
}: {
  list: MailingList
  onSettings?: () => void
  onRestore?: () => void
}) {
  if (list.archived_at)
    return (
      <Alert>
        <ArchiveIcon />
        <AlertDescription>
          <p>
            <Trans>This list is archived. It takes no new subscribers and broadcasts cannot pick it.</Trans>
          </p>
          {onRestore && (
            <Button variant="outline" size="sm" onClick={onRestore}>
              <Trans>Restore</Trans>
            </Button>
          )}
        </AlertDescription>
      </Alert>
    )
  if (list.sender_ready || !onSettings) return null
  return (
    <Alert>
      <MailWarningIcon className="text-warn" />
      <AlertDescription>
        <p>
          <Trans>
            This list has no e-mail channel that can send, so forms send no confirmation, new form subscribers keep
            waiting and nobody gets a welcome mail.
          </Trans>
        </p>
        <button type="button" className="underline underline-offset-4" onClick={onSettings}>
          <Trans>Pick a sender in the settings</Trans>
        </button>
      </AlertDescription>
    </Alert>
  )
}

export function ListPage() {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { listId = "" } = useParams()
  const { canManage } = useSession()
  const { params, set } = useAddress()
  const list = useList(listId)
  const l = list.data
  const from = useSender(l?.inbox_id ?? "", l?.channel_id)
  const [layer, setLayer] = useState<"add" | "export" | null>(null)
  const back = useBackAddress("/broadcasts/lists")
  const goBack = () => void navigate(back)
  const { toggleArchive, archiving, askDelete, dialog } = useListRemoval(l, goBack)
  const tabs: [Tab, string][] = [
    ["subscribers", t`Subscribers`],
    ["import", t`Import`],
    ["growth", t`Growth`],
    ["form", t`Form`],
    ["settings", t`Settings`],
  ]
  const tab = tabs.find(([v]) => v === params.get("tab"))?.[0] ?? "subscribers"
  const go = (v: Tab) => set({ tab: v === "subscribers" ? "" : v, import: "" })
  const mayAdd = canManage && !!l && !l.archived_at
  const menu: PageAction[][] =
    canManage && l
      ? [
          [{ id: "list-export", label: t`Consent export`, keys: "E", run: () => setLayer("export") }],
          [
            { id: "list-archive", label: l.archived_at ? t`Restore` : t`Archive`, run: toggleArchive },
            { id: "list-delete", label: t`Delete list`, run: askDelete, destructive: true },
          ],
        ]
      : []
  useHotkeys({ Escape: goBack }, tab !== "subscribers")
  usePageActions(
    {
      title: t`List`,
      actions: l
        ? [
            ...(mayAdd ? [{ id: "list-add", label: t`Add subscriber`, keys: "a", run: () => setLayer("add") }] : []),
            ...menu.flat(),
            ...tabs.map(([v, label], i) => ({
              id: `list-tab-${v}`,
              label,
              keys: String(i + 1),
              run: () => go(v),
            })),
          ]
        : [],
    },
    !layer
  )
  const facts = l && [
    l.sender_ready && from && t`From ${from}`,
    l.public ? t`Public` : t`Private`,
    l.double_opt_in ? t`Confirmation asked` : t`No confirmation`,
  ]
  return (
    <Page
      title={l?.name ?? t`List`}
      back={
        <BackButton onClick={goBack}>
          <Trans>Lists</Trans>
        </BackButton>
      }
      meta={
        l && (
          <>
            {l.description && <span dir="auto">{l.description}</span>}
            <span>{facts?.filter(Boolean).join(" · ")}</span>
          </>
        )
      }
      nav={l && <PageTabs label={t`List`} value={tab} tabs={tabs} onChange={go} />}
      actions={
        <>
          {mayAdd && tab === "subscribers" && (
            <Button onClick={() => setLayer("add")} title={`${t`Add subscriber`} (a)`}>
              <PlusIcon data-icon="inline-start" />
              <Trans>Add subscriber</Trans>
            </Button>
          )}
          {menu.length > 0 && <ActionMenu keys={!layer} groups={menu} />}
        </>
      }
    >
      {!l ? (
        list.error ? (
          <ErrorAlert error={list.error} onRetry={() => void list.refetch()} />
        ) : (
          <RowSkeletons />
        )
      ) : (
        <>
          <Notices
            list={l}
            onSettings={tab === "settings" ? undefined : () => go("settings")}
            onRestore={canManage && !archiving ? toggleArchive : undefined}
          />
          {tab === "subscribers" && <Subscribers list={l} onBack={goBack} />}
          {tab === "import" && (
            <Suspense fallback={<RowSkeletons count={3} />}>
              <Imports list={l} />
            </Suspense>
          )}
          {tab === "growth" && <Growth list={l} />}
          {tab === "form" && <SubscribeForm list={l} />}
          {tab === "settings" && <ListSettings key={l.id} list={l} />}
          <Suspense fallback={null}>
            {layer === "add" && (
              <AddSubscriber
                list={l}
                onClose={() => setLayer(null)}
                onAdded={(id) => {
                  setLayer(null)
                  set({ subscriber: id })
                }}
              />
            )}
            {layer === "export" && <ExportDialog list={l} onClose={() => setLayer(null)} />}
          </Suspense>
        </>
      )}
      {dialog}
    </Page>
  )
}
