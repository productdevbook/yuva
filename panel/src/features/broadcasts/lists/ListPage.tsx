import { Trans, useLingui } from "@lingui/react/macro"
import { ArchiveIcon, CodeIcon, MailWarningIcon, PlusIcon } from "lucide-react"
import { Suspense, useState } from "react"
import { useRoute, useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import { Pill } from "@/components/Pill"
import { ProductMark } from "@/components/ProductMark"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import { useBackAddress } from "@/features/broadcasts/BackToList"
import { Figures } from "@/features/broadcasts/Figures"
import { useList, useNewThisMonth } from "@/features/broadcasts/listQueries"
import { Growth } from "@/features/broadcasts/lists/Growth"
import { ListAside } from "@/features/broadcasts/lists/ListAside"
import { useNumber } from "@/features/broadcasts/numbers"
import { ListSettings, useListRemoval } from "@/features/broadcasts/lists/ListSettings"
import { SubscribeForm } from "@/features/broadcasts/lists/SubscribeForm"
import { Blocked } from "@/features/broadcasts/sending/Blocked"
import { Subscribers } from "@/features/broadcasts/lists/Subscribers"
import { PageTabs } from "@/features/broadcasts/PageTabs"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { useAddress } from "@/hooks/use-address"
import { useHotkeys } from "@/hooks/use-hotkeys"
import type { MailingList } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { usePageActions, type PageAction } from "@/lib/pageActions"
import { productOf, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"

const Imports = lazy(() => import("@/features/broadcasts/lists/import/Imports").then((m) => ({ default: m.Imports })))
const AddSubscriber = lazy(() =>
  import("@/features/broadcasts/lists/AddSubscriber").then((m) => ({ default: m.AddSubscriber }))
)
const NewBroadcastDialog = lazy(() =>
  import("@/features/broadcasts/NewBroadcastDialog").then((m) => ({ default: m.NewBroadcastDialog }))
)
const ExportDialog = lazy(() =>
  import("@/features/broadcasts/lists/ExportDialog").then((m) => ({ default: m.ExportDialog }))
)

type Tab = "subscribers" | "bounced" | "import" | "growth" | "form" | "settings"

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
      <div className="y-note y-in">
        <ArchiveIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
        <p className="y-grow">
          <Trans>This list is archived. It takes no new subscribers and broadcasts cannot pick it.</Trans>{" "}
          {onRestore && (
            <button type="button" className="y-lk" onClick={onRestore}>
              <Trans>Restore</Trans>
            </button>
          )}
        </p>
      </div>
    )
  if (list.sender_ready || !onSettings) return null
  return (
    <div className="y-note">
      <MailWarningIcon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <p className="y-grow">
        <Trans>
          This list has no e-mail channel that can send, so forms send no confirmation, new form subscribers keep
          waiting and nobody gets a welcome mail.
        </Trans>{" "}
        <button type="button" className="y-lk" onClick={onSettings}>
          <Trans>Pick a sender in the settings</Trans>
        </button>
      </p>
    </div>
  )
}

function ListFigures({ list }: { list: MailingList }) {
  const { t } = useLingui()
  const num = useNumber()
  const month = useNewThisMonth(list.id)
  const fresh = month !== undefined && num(month)
  return (
    <Figures
      label={t`Subscribers`}
      items={[
        {
          key: "subscribed",
          label: t`Subscriber`,
          value: num(list.counts.subscribed),
          note: fresh && <Trans>+{fresh} this month</Trans>,
        },
        {
          key: "pending",
          label: t({ message: "Waiting", context: "column of people" }),
          value: num(list.counts.pending),
          note: <Trans>confirmation e-mail sent</Trans>,
        },
        {
          key: "unsubscribed",
          label: t({ message: "Unsubscribed", context: "column of people" }),
          value: num(list.counts.unsubscribed),
          note: <Trans>so far</Trans>,
        },
      ]}
    />
  )
}

export function ListPage() {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const { listId } = useRoute("broadcasts-lists-listId").params
  const { canManage } = useSession()
  const { params, set } = useAddress()
  const num = useNumber()
  const products = useProducts()
  const list = useList(listId)
  const l = list.data
  const [layer, setLayer] = useState<"add" | "export" | "broadcast" | "triggered" | null>(null)
  const back = useBackAddress("/broadcasts/lists")
  const goBack = () => void navigate(back)
  const { toggleArchive, archiving, askDelete, dialog } = useListRemoval(l, goBack)
  const count = (n: number | undefined) =>
    !!n && (
      <span className="ms-1.5 rounded-full bg-foreground/5 px-1.5 text-xs leading-5 font-medium tabular-nums">
        {num(n)}
      </span>
    )
  const tabs: [Tab, string][] = [
    ["subscribers", t`Subscribers`],
    ["bounced", t`Bounced`],
    ["growth", t`Growth`],
    ["import", t`Import`],
    ["form", t`Form`],
    ["settings", t`Settings`],
  ]
  const labels: [Tab, React.ReactNode][] = tabs.map(([v, label]) => [
    v,
    <>
      {label}
      {v === "subscribers" && count(l && l.counts.subscribed + l.counts.pending + l.counts.unsubscribed)}
    </>,
  ])
  const tab = tabs.find(([v]) => v === params.get("tab"))?.[0] ?? "subscribers"
  const go = (v: Tab) => set({ tab: v === "subscribers" ? "" : v, import: "" })
  const mayAdd = canManage && !!l && !l.archived_at
  const sections: PageAction[] = tabs
    .filter(([v]) => v !== "subscribers" && v !== tab)
    .map(([v, label]) => ({ id: `list-open-${v}`, label, run: () => go(v) }))
  const menu: PageAction[][] = [
    ...(l ? [sections] : []),
    ...(canManage && l
      ? [
          [
            ...(mayAdd ? [{ id: "list-import", label: t`Import CSV`, keys: "i", run: () => go("import") }] : []),
            { id: "list-export", label: t`Consent export`, keys: "E", run: () => setLayer("export") },
            ...(mayAdd
              ? [
                  { id: "list-broadcast", label: t`Broadcast to this list`, run: () => setLayer("broadcast") },
                  { id: "list-triggered", label: t`Triggered e-mail`, run: () => setLayer("triggered") },
                ]
              : []),
          ],
          [
            { id: "list-archive", label: l.archived_at ? t`Restore` : t`Archive`, run: toggleArchive },
            { id: "list-delete", label: t`Delete list`, run: askDelete, destructive: true },
          ],
        ]
      : []),
  ]
  useHotkeys({ Escape: goBack }, tab !== "subscribers")
  usePageActions(
    {
      title: t`List`,
      actions: l
        ? [
            ...(mayAdd ? [{ id: "list-add", label: t`Add subscriber`, keys: "a", run: () => setLayer("add") }] : []),
            ...menu.slice(1).flat(),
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
  const product = l ? productOf(products, l.inbox_id)?.inbox : undefined
  const about = [product?.name, l?.description, l?.kind === "status" && t`Linked to the status page`]
    .filter(Boolean)
    .join(" · ")
  return (
    <Page
      page="List"
      title={
        <>
          {l && <ProductMark inbox={product} />}
          <span className="min-w-0">{l?.name ?? t`List`}</span>
        </>
      }
      crumbs={{
        trail: [{ label: t`Lists`, to: back }],
        name: l?.name ?? t`List`,
        badges: l && (l.public ? <Pill tone="info">{t`Public`}</Pill> : <Pill>{t`Private`}</Pill>),
      }}
      sub={about && <span dir="auto">{about}</span>}
      nav={l && tab !== "subscribers" && <PageTabs label={t`List`} value={tab} tabs={labels} onChange={go} />}
      aside={l && <ListAside list={l} />}
      actions={
        <>
          {l && (
            <Button variant="outline" className="max-sm:hidden" onClick={() => go("form")}>
              <CodeIcon data-icon="inline-start" />
              <Trans>Subscribe form</Trans>
            </Button>
          )}
          {mayAdd && (
            <Button onClick={() => setLayer("add")} title={`${t`Add subscriber`} (a)`}>
              <PlusIcon data-icon="inline-start" />
              <Trans>Add subscriber</Trans>
            </Button>
          )}
          {menu.some((g) => g.length > 0) && (
            <ActionMenu outline keys={!layer} groups={menu.filter((g) => g.length > 0)} />
          )}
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
          {tab === "subscribers" && (
            <>
              <ListFigures list={l} />
              <Subscribers list={l} onBack={goBack} />
            </>
          )}
          {tab === "import" && (
            <Suspense fallback={<RowSkeletons count={3} />}>
              <Imports list={l} />
            </Suspense>
          )}
          {tab === "bounced" && <Blocked listId={l.id} />}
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
            {(layer === "broadcast" || layer === "triggered") && (
              <NewBroadcastDialog triggered={layer === "triggered"} list={l} onClose={() => setLayer(null)} />
            )}
          </Suspense>
        </>
      )}
      {dialog}
    </Page>
  )
}
