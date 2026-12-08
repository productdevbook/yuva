import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { cn } from "@/lib/utils"

export type IconCard<T extends string> = {
  value: T
  icon: React.ReactNode
  title: React.ReactNode
  hint: React.ReactNode
}

export function IconCards<T extends string>({
  id,
  label,
  value,
  options,
  columns = "sm:grid-cols-3",
  onChange,
}: {
  id: string
  label: string
  value: T
  options: IconCard<T>[]
  columns?: string
  onChange: (value: T) => void
}) {
  return (
    <RadioGroup
      aria-label={label}
      value={value}
      onValueChange={(v) => onChange(v as T)}
      className={cn("grid-cols-1", columns)}
    >
      {options.map((o) => (
        <label
          key={o.value}
          htmlFor={`${id}-${o.value}`}
          className="relative flex cursor-pointer flex-col gap-1 rounded-lg border p-3 text-sm transition-colors hover:bg-muted/50 has-data-checked:border-primary has-data-checked:bg-primary/5 has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
        >
          <span className="flex items-start justify-between gap-2">
            <span className="grid size-7 place-items-center rounded-md bg-muted text-muted-foreground [&_svg]:size-4 [label:has([data-checked])_&]:bg-primary/10 [label:has([data-checked])_&]:text-primary">
              {o.icon}
            </span>
            <RadioGroupItem id={`${id}-${o.value}`} value={o.value} />
          </span>
          <span className="mt-1 font-medium">{o.title}</span>
          <span className="text-muted-foreground">{o.hint}</span>
        </label>
      ))}
    </RadioGroup>
  )
}
