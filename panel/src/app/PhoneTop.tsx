import { useLingui } from "@lingui/react/macro"
import { SearchIcon } from "lucide-react"

import { BellLink } from "@/app/BellLink"
import { WorkspaceMark } from "@/app/WorkspaceMenu"
import { useSession } from "@/lib/session"

const button =
  "relative grid size-11 shrink-0 place-items-center rounded-lg text-ink outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring"

export function PhoneTop({ onSearch }: { onSearch: () => void }) {
  const { t } = useLingui()
  const { name, logo_url } = useSession().membership.workspace
  return (
    <header className="sticky top-0 z-30 border-b bg-ground pt-[env(safe-area-inset-top)] sm:hidden">
      <div className="flex h-14 items-center gap-1 ps-4 pe-2">
        <WorkspaceMark name={name} logo={logo_url} className="size-8 text-sm" />
        <b className="min-w-0 flex-1 truncate ps-1 text-base font-semibold">{name}</b>
        <button type="button" aria-label={t`Search`} className={button} onClick={onSearch}>
          <SearchIcon aria-hidden className="size-5" />
        </button>
        <BellLink className={button} size="size-5" />
      </div>
    </header>
  )
}
