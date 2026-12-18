import { useRouter } from "@hamur/adapter-react"

import { DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel } from "@/components/ui/dropdown-menu"
import type { SettingsArea } from "@/features/settings/pages"
import { cn } from "@/lib/utils"

export function PartMenuItems({ part, areas }: { part: string; areas: SettingsArea[] }) {
  const { navigate } = useRouter()
  return areas.map((a) => (
    <DropdownMenuGroup key={a.key}>
      <DropdownMenuLabel>{a.label}</DropdownMenuLabel>
      {a.parts.map((p) => (
        <DropdownMenuItem
          key={p.key}
          className={cn("h-10", p.key === part && "bg-muted font-medium")}
          onClick={() => void navigate(p.to)}
        >
          <p.icon />
          {p.label}
        </DropdownMenuItem>
      ))}
    </DropdownMenuGroup>
  ))
}
