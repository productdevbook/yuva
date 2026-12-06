import { CheckIcon } from "lucide-react"

import { DropdownMenuItem } from "@/components/ui/dropdown-menu"

export function MoreTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: (readonly [value: T, label: React.ReactNode])[]
  value: T | null
  onChange: (value: T) => void
}) {
  return tabs.map(([v, name]) => (
    <DropdownMenuItem key={v} onClick={() => onChange(v)}>
      {name}
      {v === value && <CheckIcon className="ms-auto" />}
    </DropdownMenuItem>
  ))
}
