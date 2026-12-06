import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

export function Choices<T extends string>({
  label,
  value,
  options,
  onChange,
  size = "default",
}: {
  label: string
  value: T
  options: (readonly [value: T, label: React.ReactNode])[]
  onChange: (value: T) => void
  size?: "default" | "sm"
}) {
  return (
    <div className="-m-1 max-w-[calc(100%+0.5rem)] overflow-x-auto p-1">
      <ToggleGroup
        variant="outline"
        size={size}
        spacing={0}
        aria-label={label}
        value={[value]}
        onValueChange={([next]: string[]) => next && onChange(next as T)}
      >
        {options.map(([v, l]) => (
          <ToggleGroupItem key={v} value={v}>
            {l}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  )
}
