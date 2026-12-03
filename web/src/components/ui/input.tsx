import { Input as InputPrimitive } from "@base-ui/react/input"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

export const fieldClass =
  "w-full min-w-0 rounded-xl border border-input bg-background px-3 text-base transition-colors outline-none placeholder:text-faint hover:border-foreground/25 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive md:text-body"

export const fieldVariants = cva(fieldClass, {
  variants: {
    size: {
      sm: "h-8 rounded-lg px-2.5 text-small md:text-small",
      default: "h-9",
      lg: "h-10",
      xl: "h-12 px-3.5 text-title md:text-title",
    },
    variant: {
      default: "",
      mono: "font-mono",
      code: "font-mono text-caption md:text-caption",
    },
  },
  defaultVariants: { size: "default", variant: "default" },
})

function Input({
  className,
  type,
  size,
  variant,
  ...props
}: Omit<React.ComponentProps<"input">, "size"> & VariantProps<typeof fieldVariants>) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(fieldVariants({ size, variant }), className)}
      {...props}
    />
  )
}

export { Input }
