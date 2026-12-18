import type { VariantProps } from "class-variance-authority"
import { Link } from "@hamur/adapter-react"

import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function LinkButton({
  variant,
  size,
  className,
  ...props
}: React.ComponentProps<typeof Link> & VariantProps<typeof buttonVariants>) {
  return <Link data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />
}
