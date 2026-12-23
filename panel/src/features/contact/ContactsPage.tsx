import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { Suspense, useRef, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ListError } from "@/components/ListError"
import { ListEmpty, ListFrame, ListSearch, ListTable, ListTools } from "@/components/List"
import { ListColumnsButton, useHiddenColumns } from "@/components/ListControls"
import { Page } from "@/components/Page"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import { useDirectory } from "@/features/contact/directory"
import { DuplicatesBanner } from "@/features/contact/DuplicatesBanner"
import { KeyHints } from "@/features/contact/KeyHints"
import { useDuplicates } from "@/features/contact/pairs"
import { PeopleFoot, PeopleHead } from "@/features/contact/PeopleHead"
import { useContactViewMutations, useContactViews, useExportPeople } from "@/features/contact/peopleQueries"
import { filtersOf } from "@/features/contact/views"
import { PeopleBulk } from "@/features/contact/PeopleBulk"
import { ActiveFilters, PeopleFilter } from "@/features/contact/PeopleFilter"
import { PeopleTable } from "@/features/contact/PeopleTable"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { useListCursor } from "@/features/inbox/listCursor"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useQueryString } from "@/hooks/use-query"
import { useSelection } from "@/hooks/use-selection"
import { lazy } from "@/lib/lazy"
import { usePageActions } from "@/lib/pageActions"
import { useSession } from "@/lib/session"
import { keyLabel, SHORTCUTS } from "@/lib/shortcuts"
import { toast } from "@/lib/toast"

const AddContactDialog = lazy(() =>
  import("@/features/contact/AddContactDialog").then((m) => ({ default: m.AddContactDialog }))
)
const Duplicates = lazy(() => import("@/features/contact/Duplicates").then((m) => ({ default: m.Duplicates })))
const SaveViewDialog = lazy(() =>
  import("@/features/contact/SaveViewDialog").then((m) => ({ default: m.SaveViewDialog }))
)
const Companies = lazy(() => import("@/features/contact/Companies").then((m) => ({ default: m.Companies })))

export function ContactsPage() {
  const { t } = useLingui()
  const { canManage } = useSession()
  const { navigate, replace } = useRouter()
  const search = useQueryString()
  const directory = useDirectory()
  const { query, people, tab, set } = directory
  const [hidden, setHidden] = useHiddenColumns("people", ["plan", "tags", "lists", "created"])
  const duplicates = useDuplicates()
  const pairs = duplicates.pairs
  const views = useContactViews().data ?? []
  const { remove: removeView } = useContactViewMutations()
  const [adding, setAdding] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const listing = tab !== "duplicates" && tab !== "companies"
  const here = new URLSearchParams(search)
  const view = views.find((v) => v.id === here.get("view"))
  const saving = here.get("save") === "1"
  const unsaved = new URLSearchParams([...here.entries()].filter(([k]) => k !== "save"))
  const at = (change: Record<string, string>) => {
    const next = new URLSearchParams()
    const product = here.get("product")
    if (product) next.set("product", product)
    for (const [k, v] of Object.entries(change)) next.set(k, v)
    const out = next.toString()
    return out ? `/contacts?${out}` : "/contacts"
  }
  const current = view
    ? `view:${view.id}`
    : here.get("open") === "1"
      ? "open"
      : here.get("blocked") === "1"
        ? "blocked"
        : tab
  const filters = filtersOf(here)
  const savable = listing && !view && Object.keys(filters).some((k) => k !== "product_inbox_id")
  const saveTo = savable ? `/contacts?${new URLSearchParams([...here.entries(), ["save", "1"]])}` : undefined
  const counts = directory.counts
  const total =
    current === "open"
      ? counts?.has_open
      : tab === "customers"
        ? counts?.known
        : tab === "visitors"
          ? counts?.visitor
          : tab === "all"
            ? counts?.total
            : undefined
  const open = (id: string) => void navigate(`/contacts/${id}${search}`)
  const { cursorId, moveCursor, openCursor } = useListCursor(people, null, open, listing, scroller, true, true)
  const selection = useSelection(canManage ? people.map((c) => c.id) : [], `${tab}${directory.q}`)
  const exporting = useExportPeople()
  const exportable = canManage && listing && !exporting.isPending
  const exportAll = () => exporting.mutate(directory.matching)
  usePageActions({
    title: t`People`,
    actions: [
      { id: "people-search", label: t`Search people`, run: () => input.current?.focus() },
      { id: "people-add", label: t`Add a person`, keys: SHORTCUTS.newMail, run: () => setAdding(true) },
      ...(canManage
        ? [{ id: "people-import", label: t`Import people`, run: () => void navigate("/contacts/import") }]
        : []),
      ...(exportable ? [{ id: "people-export", label: t`Export all matching`, run: exportAll }] : []),
      ...(canManage && listing
        ? [
            {
              id: "people-select",
              label: t`Select the person under the cursor`,
              keys: SHORTCUTS.select,
              run: () => cursorId && selection.toggle(cursorId),
            },
          ]
        : []),
    ],
  })
  const tools = listing && (
    <>
      <ListTools>
        <ListSearch
          input={input}
          label={t`Search people`}
          placeholder={t`Name or e-mail`}
          value={directory.q}
          onChange={(q) => set({ q })}
          onKey={(key) => (key === "Enter" ? openCursor() : moveCursor(key === "ArrowDown" ? 1 : -1))}
        />
        <PeopleFilter directory={directory} />
        <ListColumnsButton
          columns={[
            { key: "plan", label: t`Plan` },
            { key: "tags", label: t`People tags` },
            { key: "lists", label: t`Lists` },
            { key: "created", label: t`First seen` },
          ]}
          hidden={hidden}
          onChange={setHidden}
        />
      </ListTools>
      <ActiveFilters directory={directory} />
    </>
  )
  return (
    <Page
      title={t`People`}
      heading={t`People`}
      sub={<Trans>Everyone who writes to you, or signs in where your chat runs.</Trans>}
      scroller={scroller}
      actions={
        <>
          <Button onClick={() => setAdding(true)}>
            <PlusIcon data-icon="inline-start" />
            <Trans>Add person</Trans>
          </Button>
          <ActionMenu
            keys
            groups={[
              [
                {
                  id: "people-duplicates",
                  label: tab === "duplicates" ? t`Show all people` : t`Find duplicates`,
                  run: () => set({ tab: tab === "duplicates" ? "" : "duplicates" }),
                },
                ...(canManage
                  ? [
                      { id: "people-import-menu", label: t`Import`, run: () => void navigate("/contacts/import") },
                      { id: "people-fields", label: t`Person fields`, run: () => void navigate("/settings/fields") },
                    ]
                  : []),
                ...(exportable ? [{ id: "people-export-menu", label: t`Export all matching`, run: exportAll }] : []),
                ...(saveTo
                  ? [{ id: "people-save-view", label: t`Save this filter`, run: () => void navigate(saveTo) }]
                  : []),
                ...(view
                  ? [
                      {
                        id: "people-delete-view",
                        label: t`Delete this view`,
                        run: () =>
                          removeView.mutate(view, {
                            onSuccess: () => void replace("/contacts", { block: false }),
                            onError: () => toast(t`Only who made the view, or an owner or admin, can delete it`),
                          }),
                      },
                    ]
                  : []),
              ],
            ]}
          />
        </>
      }
    >
      {tab === "all" && !directory.narrowed && <DuplicatesBanner pairs={pairs} to={at({ tab: "duplicates" })} />}
      {!listing && (
        <ListFrame>
          <PeopleHead
            current={current}
            at={at}
            counts={counts}
            duplicates={pairs.length > 0 && duplicates.more ? `${pairs.length}+` : pairs.length}
            views={views}
            save={saveTo}
          />
        </ListFrame>
      )}
      {!listing && tools}
      {tab === "duplicates" ? (
        <Suspense fallback={<RowSkeletons count={4} />}>
          <Duplicates />
        </Suspense>
      ) : tab === "companies" ? (
        query.error && !query.data ? (
          <ListError error={directory.refused?.detail ?? query.error} onRetry={() => void query.refetch()} />
        ) : query.isPending ? (
          <RowSkeletons />
        ) : (
          <Suspense fallback={<RowSkeletons count={4} />}>
            <Companies directory={directory} search={search} />
          </Suspense>
        )
      ) : (
        <ListFrame>
          <PeopleHead
            current={current}
            at={at}
            counts={counts}
            duplicates={pairs.length > 0 && duplicates.more ? `${pairs.length}+` : pairs.length}
            views={views}
            save={saveTo}
          />
          {tools}
          {query.error && !query.data ? (
            <div className="border-t p-4">
              <ListError error={directory.refused?.detail ?? query.error} onRetry={() => void query.refetch()} />
            </div>
          ) : query.isPending ? (
            <ListTable label={t`People`} columns={[]} rows={[]} rowKey={String} loading />
          ) : people.length > 0 ? (
            <PeopleTable
              foot={<PeopleFoot directory={directory} total={total} />}
              bulk={canManage && <PeopleBulk people={people} selection={selection} />}
              people={people}
              hidden={hidden}
              cursorId={cursorId}
              selection={canManage ? selection : undefined}
              search={search}
              sort={directory.recent ? "last_seen" : "created"}
              onSort={
                directory.q
                  ? undefined
                  : (next) => set({ sort: next === "last_seen" ? next : "", ...(tab === "recent" ? { tab: "" } : {}) })
              }
            />
          ) : directory.narrowed ? (
            <ListEmpty
              title={<Trans>Nobody matches this filter</Trans>}
              action={
                <Button variant="outline" onClick={directory.clear}>
                  <Trans>Clear the filters</Trans>
                </Button>
              }
            />
          ) : (
            <ListEmpty
              title={<Trans>Nobody here yet</Trans>}
              text={<Trans>Everyone who writes to you, or signs in where your chat runs, appears here.</Trans>}
            />
          )}
        </ListFrame>
      )}
      {tab === "companies" && <MoreButton query={query} />}
      {listing && people.length > 0 && (
        <KeyHints
          hints={[
            [[...keyLabel(SHORTCUTS.next), ...keyLabel(SHORTCUTS.previous)], t`move`],
            ...(canManage ? [[keyLabel(SHORTCUTS.select), t`select`] as [string[], string]] : []),
            [["Enter"], t`open`],
            [keyLabel(SHORTCUTS.newMail), t`add a person`],
          ]}
        />
      )}
      {saving && (
        <Suspense fallback={null}>
          <SaveViewDialog
            filters={filters}
            onClose={() => void replace(`/contacts?${unsaved}`, { block: false })}
            onDone={(v) => {
              toast(t`View saved`)
              void replace(`/contacts?view=${v.id}&${unsaved}`, { block: false })
            }}
          />
        </Suspense>
      )}
      {adding && (
        <Suspense fallback={null}>
          <AddContactDialog onClose={() => setAdding(false)} />
        </Suspense>
      )}
    </Page>
  )
}
