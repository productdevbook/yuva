import { useLingui } from "@lingui/react/macro"
import { SearchIcon } from "lucide-react"

import { BellLink } from "@/app/BellLink"
import { WorkspaceMark } from "@/app/WorkspaceMenu"
import { useSession } from "@/lib/session"

export function PhoneTop({ onSearch }: { onSearch: () => void }) {
  const { t } = useLingui()
  const { name, logo_url } = useSession().membership.workspace
  return (
    <div className="y-ptop">
      <WorkspaceMark name={name} logo={logo_url} />
      <b className="y-el">{name}</b>
      <button type="button" className="y-bt" aria-label={t`Search`} onClick={onSearch}>
        <SearchIcon aria-hidden className="y-i" size={20} />
      </button>
      <BellLink className="y-bt" size={20} />
    </div>
  )
}
