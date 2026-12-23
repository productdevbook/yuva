import { Trans, useLingui } from "@lingui/react/macro"
import { EllipsisIcon, ListFilterIcon, PencilIcon, PlusIcon, SearchIcon } from "lucide-react"
import { Suspense, useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { IconButton } from "@/components/IconButton"
import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import { InputGroupButton } from "@/components/ui/input-group"
import type { InboxAddress } from "@/features/inbox/address"
import { FilterMenu } from "@/features/inbox/filters/FilterMenu"
import { InboxChips } from "@/features/inbox/InboxChips"
import { useListCounts } from "@/features/inbox/queries"
import { Search } from "@/features/inbox/Search"
import { useListName } from "@/features/inbox/viewNames"
import type { ViewActions } from "@/features/inbox/views/useViewActions"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { lazy } from "@/lib/lazy"
import { SHORTCUTS } from "@/lib/shortcuts"
import { cn } from "@/lib/utils"

const ActiveFilters = lazy(() =>
  import("@/features/inbox/filters/ActiveFilters").then((m) => ({ default: m.ActiveFilters }))
)
const ViewMenuItems = lazy(() => import("@/features/inbox/ViewMenuItems").then((m) => ({ default: m.ViewMenuItems })))

export function ListHead({
  address,
  views,
  onSelect,
  stats,
  start,
  text,
  action,
  search = true,
}: {
  address: InboxAddress
  views: ViewActions
  onSelect?: () => void
  stats?: React.ReactNode
  start?: React.ReactNode
  text?: React.ReactNode
  action?: React.ReactNode
  search?: boolean
}) {
  const { t, i18n } = useLingui()
  const { navigate } = useRouter()
  const [searching, setSearching] = useState(false)
  const todo = useListCounts(address).data?.all
  const write = () => void navigate(address.href({ new: "1" }))
  useHotkeys({ [SHORTCUTS.newMail]: write })
  const title = useListName(address)
  const count = address.view === "todo" && !address.saved && !address.assignee && todo ? todo : undefined
  const open = searching || !!address.q
  return (
    <header className="flex flex-col gap-4">
      <div className="flex min-h-9 items-center gap-2">
        {start}
        <h1 className="min-w-0 flex-1 truncate text-[22px] leading-tight font-medium">
          {title}
          {count !== undefined && (
            <span className="ms-2 font-normal text-muted-foreground tabular-nums lg:hidden">
              {new Intl.NumberFormat(i18n.locale).format(count)}
            </span>
          )}
        </h1>
        {search && (
          <IconButton
            label={t`Search conversations`}
            size="icon"
            className="size-10 @3xl:hidden"
            aria-pressed={open}
            onClick={() => setSearching((s) => !s)}
          >
            <SearchIcon />
          </IconButton>
        )}
        {search && (
          <span className="@3xl:hidden">
            <FilterMenu
              address={address}
              button={
                <Button
                  variant={address.narrowed ? "secondary" : "ghost"}
                  size="icon"
                  className="size-10"
                  aria-label={t`Filter`}
                  title={t`Filter`}
                >
                  <ListFilterIcon />
                </Button>
              }
            />
          </span>
        )}
        {!action && (
          <IconButton
            label={t`New conversation`}
            size="icon"
            className="size-10 max-md:hidden @3xl:hidden"
            onClick={write}
          >
            <PlusIcon />
          </IconButton>
        )}
        <MenuButton
          align="end"
          className="w-64"
          button={
            <Button
              variant="ghost"
              size="icon"
              className="@max-3xl:size-10"
              aria-label={t`View options`}
              title={t`View options`}
            >
              <EllipsisIcon />
            </Button>
          }
        >
          <Suspense fallback={null}>
            <ViewMenuItems address={address} views={views} onSelect={onSelect} />
          </Suspense>
        </MenuButton>
        {action ?? (
          <Button onClick={write} className="@max-3xl:hidden">
            <PlusIcon data-icon="inline-start" />
            <Trans>New conversation</Trans>
          </Button>
        )}
      </div>
      {text && <div className="-mt-2 flex flex-col gap-2 text-[13px] text-muted-foreground">{text}</div>}
      <InboxChips address={address} views={views} />
      {stats}
      {search && (
        <div className={cn(!open && "@max-3xl:hidden")}>
          <Search
            address={address}
            autoFocus={searching}
            filter={
              <>
                <InputGroupButton size="xs" className="max-sm:hidden" onClick={views.add}>
                  <ListFilterIcon data-icon="inline-start" />
                  <Trans>Save as view</Trans>
                </InputGroupButton>
                <FilterMenu address={address} />
              </>
            }
          />
        </div>
      )}
      {(address.narrowed || address.scope) && (
        <Suspense fallback={null}>
          <ActiveFilters address={address} />
        </Suspense>
      )}
      {!action && (
        <Button
          size="icon-lg"
          className="fixed end-4 bottom-[calc(var(--tab-inset)+1.5rem)] z-20 size-14 rounded-2xl shadow-lg md:hidden"
          aria-label={t`New conversation`}
          onClick={write}
        >
          <PencilIcon />
        </Button>
      )}
    </header>
  )
}
