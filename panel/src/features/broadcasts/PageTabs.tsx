import { LineTabs } from "@/components/LineTabs"

export function PageTabs<T extends string>({
  label,
  value,
  tabs,
  onChange,
}: {
  label: string
  value: T
  tabs: (readonly [value: T, label: React.ReactNode])[]
  onChange: (value: T) => void
}) {
  return <LineTabs label={label} value={value} tabs={tabs} onChange={onChange} />
}
