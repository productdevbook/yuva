import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon } from "lucide-react"
import { useRouter } from "@hamur/adapter-react"

import { ListFoot, ListTabs } from "@/components/List"
import { MenuButton } from "@/components/MenuButton"
import { Button } from "@/components/ui/button"
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
} from "@/components/ui/dropdown-menu"
import type { Directory } from "@/features/contact/directory"
import type { ContactCounts } from "@/features/contact/peopleQueries"
import { usePeopleNames } from "@/features/contact/PeopleNav"
import { viewLink } from "@/features/contact/views"
import type { SavedView } from "@/lib/api"

function count(n: number | undefined, locale: string) {
  return n === undefined ? undefined : new Intl.NumberFormat(locale).format(n)
}

export function PeopleHead({
  current,
  at,
  counts,
  duplicates,
  views,
  save,
}: {
  current: string
  at: (change: Record<string, string>) => string
  counts?: ContactCounts
  duplicates: React.ReactNode
  views: SavedView[]
  save?: string
}) {
  const { t, i18n } = useLingui()
  const { navigate } = useRouter()
  const names = usePeopleNames()
  const tabs = [
    { key: "all", to: at({}), label: t`All`, count: counts?.total },
    { key: "open", to: at({ open: "1" }), label: names.open, count: counts?.has_open },
    { key: "blocked", to: at({ blocked: "1" }), label: names.blocked },
  ]
  const more: [string, string, string, React.ReactNode][] = [
    ["customers", at({ tab: "customers" }), names.customers, count(counts?.known, i18n.locale)],
    ["visitors", at({ tab: "visitors" }), names.visitors, count(counts?.visitor, i18n.locale)],
    ["recent", at({ tab: "recent" }), names.recent, undefined],
    ["duplicates", at({ tab: "duplicates" }), names.duplicates, duplicates || undefined],
    ["companies", at({ tab: "companies" }), names.companies, undefined],
  ]
  const saved = views.map((v) => [`view:${v.id}`, viewLink(v), v.name] as const)
  const picked = [...more, ...saved].find(([key]) => key === current)
  const go = (key: string) => {
    const to = [...more, ...saved].find(([k]) => k === key)?.[1]
    if (to) void navigate(to)
  }
  return (
    <div className="flex items-center border-b pe-2">
      <div className="min-w-0 flex-1 [&>nav]:border-b-0">
        <ListTabs label={t`Kinds of people`} current={current} tabs={tabs} />
      </div>
      <MenuButton
        align="end"
        className="w-64"
        button={
          <Button variant={picked ? "secondary" : "ghost"} size="sm" className="shrink-0 max-sm:h-10">
            <span className="max-w-40 truncate">{picked ? picked[2] : t`More`}</span>
            <ChevronDownIcon data-icon="inline-end" />
          </Button>
        }
      >
        <DropdownMenuRadioGroup value={picked?.[0] ?? ""} onValueChange={(v: string) => go(v)}>
          {more.map(([key, , label, n]) => (
            <DropdownMenuRadioItem closeOnClick key={key} value={key}>
              {label}
              {n !== undefined && <DropdownMenuShortcut>{n}</DropdownMenuShortcut>}
            </DropdownMenuRadioItem>
          ))}
          {(saved.length > 0 || save) && (
            <DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>
                <Trans>Saved views</Trans>
              </DropdownMenuLabel>
              {saved.map(([key, , label]) => (
                <DropdownMenuRadioItem closeOnClick key={key} value={key}>
                  <span className="truncate">{label}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuGroup>
          )}
        </DropdownMenuRadioGroup>
        {save && (
          <DropdownMenuItem onClick={() => void navigate(save)}>
            <Trans>Save this filter</Trans>
          </DropdownMenuItem>
        )}
      </MenuButton>
    </div>
  )
}

export function PeopleFoot({ directory, total }: { directory: Directory; total?: number }) {
  const { i18n } = useLingui()
  const { query, people } = directory
  if (!query.hasNextPage) return null
  const shown = count(people.length, i18n.locale)
  const all = count(total, i18n.locale)
  return (
    <ListFoot
      range={
        all ? (
          <Trans>
            {shown} of {all} shown
          </Trans>
        ) : (
          <Trans>First {shown} shown</Trans>
        )
      }
      page={
        <Button
          variant="outline"
          size="sm"
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          <Trans>Show more</Trans>
        </Button>
      }
    />
  )
}
