import { useLingui } from "@lingui/react/macro"
import { ChevronDownIcon } from "lucide-react"
import { Link, useRouter } from "@hamur/adapter-react"

import { MenuButton } from "@/components/MenuButton"
import { DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuShortcut } from "@/components/ui/dropdown-menu"
import type { InboxAddress, InboxView } from "@/features/inbox/address"
import { useListCounts } from "@/features/inbox/queries"

function Count({ n }: { n?: number }) {
  const { i18n } = useLingui()
  if (!n) return null
  return <span className="y-k">{new Intl.NumberFormat(i18n.locale).format(n)}</span>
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
    <div role="tablist" aria-label={t`Status`} className="y-tbs y-stb">
      {main.map(([v, label, n]) => (
        <Link
          key={v}
          to={address.href({ view: v })}
          role="tab"
          aria-selected={here(v)}
          aria-current={here(v) ? "page" : undefined}
        >
          {label}
          <Count n={n} />
        </Link>
      ))}
      <MenuButton
        align="start"
        className="w-56"
        button={
          <button type="button" role="tab" aria-selected={!!picked}>
            {picked ? picked[1] : t`Other`}
            {picked && <Count n={picked[2]} />}
            <ChevronDownIcon aria-hidden className="y-i" size={14} />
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
    </div>
  )
}
