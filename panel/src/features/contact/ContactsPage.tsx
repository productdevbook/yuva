import { Trans, useLingui } from "@lingui/react/macro"
import {
  BanIcon,
  ClockIcon,
  CopyIcon,
  GlobeIcon,
  InboxIcon,
  PlusIcon,
  UserRoundCheckIcon,
  UsersIcon,
} from "lucide-react"
import { lazy, Suspense, useRef, useState } from "react"
import { useLocation, useNavigate } from "react-router"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { ActionMenu } from "@/features/conversation/header/ActionMenu"
import { Page } from "@/components/Page"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SideNav } from "@/components/SideNav"
import { Button } from "@/components/ui/button"
import { DeletePeople } from "@/features/contact/DeletePeople"
import { useDirectory, type PeopleTab } from "@/features/contact/directory"
import { ActiveFilters, PeopleFilter } from "@/features/contact/PeopleFilter"
import { PeopleSearch } from "@/features/contact/PeopleSearch"
import { PeopleTable } from "@/features/contact/PeopleTable"
import { useListCursor } from "@/features/inbox/listCursor"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useSelection } from "@/hooks/use-selection"
import { usePageActions } from "@/lib/pageActions"
import { useSession } from "@/lib/session"
import { SHORTCUTS } from "@/lib/shortcuts"

const AddContactDialog = lazy(() =>
  import("@/features/contact/AddContactDialog").then((m) => ({ default: m.AddContactDialog }))
)
const Duplicates = lazy(() => import("@/features/contact/Duplicates").then((m) => ({ default: m.Duplicates })))

function useTabNames(): Record<PeopleTab, string> {
  const { t } = useLingui()
  return {
    all: t`All`,
    customers: t`Customers`,
    visitors: t`Visitors`,
    recent: t`Recently active`,
    duplicates: t`Duplicates`,
  }
}

export function ContactsPage() {
  const { t } = useLingui()
  const { canManage } = useSession()
  const navigate = useNavigate()
  const { search } = useLocation()
  const directory = useDirectory()
  const { query, people, tab, set } = directory
  const names = useTabNames()
  const [adding, setAdding] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const listing = tab !== "duplicates"
  const here = new URLSearchParams(search)
  const at = (change: Record<string, string>) => {
    const next = new URLSearchParams()
    const product = here.get("product")
    if (product) next.set("product", product)
    for (const [k, v] of Object.entries(change)) next.set(k, v)
    const out = next.toString()
    return out ? `/contacts?${out}` : "/contacts"
  }
  const current = here.get("open") === "1" ? "open" : here.get("blocked") === "1" ? "blocked" : tab
  const open = (id: string) => void navigate(`/contacts/${id}${search}`)
  const { cursorId, moveCursor, openCursor } = useListCursor(people, null, open, listing, scroller, true, true)
  const selection = useSelection(canManage ? people.map((c) => c.id) : [], `${tab}${directory.q}`)
  usePageActions({
    title: t`People`,
    actions: [
      { id: "people-search", label: t`Search people`, run: () => input.current?.focus() },
      { id: "people-add", label: t`Add a person`, keys: SHORTCUTS.newMail, run: () => setAdding(true) },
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
  return (
    <Page
      title={t`People`}
      heading={
        current === "open"
          ? t`With an open conversation`
          : current === "blocked"
            ? t`Blocked`
            : tab === "all"
              ? t`All people`
              : names[tab]
      }
      scroller={scroller}
      tabs={
        <SideNav
          label={t`People`}
          current={current}
          groups={[
            {
              items: [
                { key: "all", to: at({}), label: t`All people`, icon: <UsersIcon /> },
                {
                  key: "customers",
                  to: at({ tab: "customers" }),
                  label: names.customers,
                  icon: <UserRoundCheckIcon />,
                },
                { key: "visitors", to: at({ tab: "visitors" }), label: names.visitors, icon: <GlobeIcon /> },
                { key: "open", to: at({ open: "1" }), label: t`With an open conversation`, icon: <InboxIcon /> },
                { key: "recent", to: at({ tab: "recent" }), label: names.recent, icon: <ClockIcon /> },
                { key: "blocked", to: at({ blocked: "1" }), label: t`Blocked`, icon: <BanIcon /> },
              ],
            },
            {
              items: [
                { key: "duplicates", to: at({ tab: "duplicates" }), label: names.duplicates, icon: <CopyIcon /> },
              ],
            },
          ]}
        />
      }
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
                  label: listing ? t`Find duplicates` : t`Show all people`,
                  run: () => set({ tab: listing ? "duplicates" : "" }),
                },
              ],
            ]}
          />
        </>
      }
    >
      {selection.count > 0 ? (
        <DeletePeople people={people} selection={selection} />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {listing && (
            <PeopleSearch
              input={input}
              value={directory.q}
              onChange={(q) => set({ q })}
              onKey={(key) => (key === "Enter" ? openCursor() : moveCursor(key === "ArrowDown" ? 1 : -1))}
            />
          )}
          {listing && <PeopleFilter directory={directory} />}
        </div>
      )}
      <ActiveFilters directory={directory} />
      {!listing ? (
        <Suspense fallback={<RowSkeletons count={4} />}>
          <Duplicates />
        </Suspense>
      ) : query.error && !query.data ? (
        <ListError error={query.error} onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <RowSkeletons />
      ) : people.length > 0 ? (
        <section>
          <PeopleTable
            people={people}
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
        </section>
      ) : directory.narrowed ? (
        <EmptyPage
          title={directory.partly ? <Trans>Nobody found so far</Trans> : <Trans>Nobody found</Trans>}
          action={
            <Button variant="outline" onClick={directory.clear}>
              <Trans>Clear the filters</Trans>
            </Button>
          }
        />
      ) : (
        <EmptyPage
          icon={<UsersIcon />}
          title={<Trans>Nobody here yet</Trans>}
          text={<Trans>Everyone who writes to you, or signs in where your chat runs, appears here.</Trans>}
        />
      )}
      {listing && <MoreButton query={query} />}
      {adding && (
        <Suspense fallback={null}>
          <AddContactDialog onClose={() => setAdding(false)} />
        </Suspense>
      )}
    </Page>
  )
}
