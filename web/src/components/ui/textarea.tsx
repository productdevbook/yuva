import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

import { fieldClass } from "@/components/ui/input"

const textareaVariants = cva(cn(fieldClass, "field-sizing-content min-h-16 py-2"), {
  variants: {
    variant: {
      default: "",
      mono: "font-mono",
      code: "font-mono text-caption md:text-caption",
      reading: "text-reading md:text-reading",
    },
  },
  defaultVariants: { variant: "default" },
})

function Textarea({
  className,
  variant,
  ...props
}: React.ComponentProps<"textarea"> & VariantProps<typeof textareaVariants>) {
  return <textarea data-slot="textarea" className={cn(textareaVariants({ variant }), className)} {...props} />
}

export { Textarea }
