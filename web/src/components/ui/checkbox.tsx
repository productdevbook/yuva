import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox"
import { cn } from "@/lib/utils"
import { CheckIcon, MinusIcon } from "lucide-react"

const tones = {
  default: "",
  ink: "rounded-sm border-[1.5px] border-faint bg-transparent hover:border-foreground data-checked:border-foreground data-checked:bg-foreground data-checked:text-background data-indeterminate:border-foreground data-indeterminate:bg-foreground data-indeterminate:text-background",
}

function Checkbox({
  className,
  tone = "default",
  ...props
}: CheckboxPrimitive.Root.Props & { tone?: keyof typeof tones }) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        "relative flex size-4 shrink-0 items-center justify-center rounded-[5px] border border-input bg-background transition-colors outline-none after:absolute after:-inset-2 hover:border-foreground/40 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground data-indeterminate:border-primary data-indeterminate:bg-primary data-indeterminate:text-primary-foreground",
        tones[tone],
        className
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator
        className="grid place-content-center [&>svg]:size-3"
        render={(p, state) => <span {...p}>{state.indeterminate ? <MinusIcon /> : <CheckIcon strokeWidth={3} />}</span>}
      />
    </CheckboxPrimitive.Root>
  )
}

export { Checkbox }
