import { Field, FieldContent, FieldDescription, FieldLabel, FieldTitle } from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { cn } from "@/lib/utils"

type RadioChoice<T extends string> = {
  value: T
  title: React.ReactNode
  hint?: React.ReactNode
  icon?: React.ReactNode
  disabled?: boolean
  testId?: string
}

export function RadioChoices<T extends string>({
  id,
  value,
  onChange,
  items,
  label,
  columns,
  look = "boxed",
  className,
}: {
  id: string
  value: T
  onChange: (v: T) => void
  items: RadioChoice<T>[]
  label: string
  columns?: boolean
  look?: "boxed" | "ruled"
  className?: string
}) {
  if (look === "ruled")
    return (
      <RadioGroup
        value={value}
        onValueChange={(v) => v !== value && onChange(v as T)}
        aria-label={label}
        className={cn("gap-0 divide-y divide-hairline border-y border-hairline", className)}
      >
        {items.map((it) => (
          <label
            key={it.value}
            htmlFor={`${id}-${it.value}`}
            data-disabled={it.disabled || undefined}
            className="flex cursor-pointer items-start gap-3 px-1 py-3 transition-colors duration-120 hover:bg-row-hover data-disabled:cursor-not-allowed data-disabled:hover:bg-transparent"
          >
            <RadioGroupItem
              value={it.value}
              id={`${id}-${it.value}`}
              disabled={it.disabled}
              className="mt-0.5"
              data-testid={it.testId}
            />
            {it.icon && <span className="shrink-0 text-muted-foreground [&_svg]:size-4">{it.icon}</span>}
            <span className={cn("flex min-w-0 flex-col gap-0.5", it.disabled && "opacity-60")}>
              <span className="text-small font-medium">{it.title}</span>
              {it.hint && <span className="text-caption text-muted-foreground">{it.hint}</span>}
            </span>
          </label>
        ))}
      </RadioGroup>
    )
  return (
    <RadioGroup
      value={value}
      onValueChange={(v) => v !== value && onChange(v as T)}
      aria-label={label}
      className={cn("gap-2", columns && "sm:grid-cols-2", className)}
    >
      {items.map((it) => (
        <FieldLabel key={it.value} htmlFor={`${id}-${it.value}`} className="w-full">
          <Field orientation="horizontal" data-disabled={it.disabled || undefined}>
            <RadioGroupItem value={it.value} id={`${id}-${it.value}`} disabled={it.disabled} data-testid={it.testId} />
            {it.icon && <span className="shrink-0 text-muted-foreground [&_svg]:size-4">{it.icon}</span>}
            <FieldContent>
              <FieldTitle>{it.title}</FieldTitle>
              {it.hint && <FieldDescription className="text-caption">{it.hint}</FieldDescription>}
            </FieldContent>
          </Field>
        </FieldLabel>
      ))}
    </RadioGroup>
  )
}
