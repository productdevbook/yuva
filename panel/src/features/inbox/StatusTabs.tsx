import { useLingui } from "@lingui/react/macro"
import { ChevronDownIcon } from "lucide-react"
import { Link, useRouter } from "@hamur/adapter-react"

import { MenuButton } from "@/components/MenuButton"
import { DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuShortcut } from "@/components/ui/dropdown-menu"
import type { InboxAddress, InboxView } from "@/features/inbox/address"
import { useListCounts } from "@/features/inbox/queries"
import { cn } from "@/lib/utils"

const TAB =
  "relative flex h-11 shrink-0 items-center gap-1.5 px-2 text-sm whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"

function Count({ n, on }: { n?: number; on: boolean }) {
  const { i18n } = useLingui()
  if (!n) return null
  return (
    <span
      className={cn(
        "rounded-full bg-muted px-1.5 text-xs leading-[18px] font-semibold text-ink-quiet tabular-nums",
        on && "text-ink"
      )}
    >
      {new Intl.NumberFormat(i18n.locale).format(n)}
    </span>
  )
}

function Bar({ on }: { on: boolean }) {
  return on ? <span aria-hidden className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand" /> : null
}

export function StatusTabs({ address }: { address: InboxAddress }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const counts = useListCounts(address).data
  const here = (v: InboxView) => address.view === v && !address.saved
  const main: [InboxView, string, number | undefined][] = [
    ["todo", t`Open`, counts?.all],
    ["waiting", t`Pending`, counts?.pending],
  ]
  const more: [InboxView, string, number | undefined][] = [
    ["snoozed", t({ message: "Snoozed", context: "mail folder" }), counts?.snoozed],
    ["done", t`Closed`, undefined],
  ]
  const picked = more.find(([v]) => here(v))
  return (
    <nav aria-label={t`Status`} className="flex min-w-0 items-center border-b px-2">
      {main.map(([v, label, n]) => (
        <Link
          key={v}
          to={address.href({ view: v })}
          aria-current={here(v) ? "page" : undefined}
          className={cn(TAB, here(v) ? "font-semibold text-ink" : "font-medium text-ink-quiet hover:text-ink")}
        >
          {label}
          <Count n={n} on={here(v)} />
          <Bar on={here(v)} />
        </Link>
      ))}
      <MenuButton
        align="start"
        className="w-56"
        button={
          <button
            type="button"
            className={cn(TAB, picked ? "font-semibold text-ink" : "font-medium text-ink-quiet hover:text-ink")}
          >
            {picked ? picked[1] : t`Other`}
            {picked && <Count n={picked[2]} on />}
            <ChevronDownIcon aria-hidden className="size-3.5" />
            <Bar on={!!picked} />
          </button>
        }
      >
        <DropdownMenuRadioGroup
          value={picked?.[0] ?? ""}
          onValueChange={(v: string) => void navigate(address.href({ view: v }))}
        >
          {more.map(([v, label, n]) => (
            <DropdownMenuRadioItem closeOnClick key={v} value={v}>
              {label}
              {!!n && <DropdownMenuShortcut>{n}</DropdownMenuShortcut>}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </MenuButton>
    </nav>
  )
}
