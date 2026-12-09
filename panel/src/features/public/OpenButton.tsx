import { ExternalLinkIcon } from "lucide-react"

import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function OpenButton({
  href,
  children,
  size,
  className,
}: {
  href: string
  children: React.ReactNode
  size?: "sm" | "default"
  className?: string
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      data-slot="button"
      className={cn(buttonVariants({ variant: "outline", size }), className)}
    >
      <ExternalLinkIcon data-icon="inline-start" />
      {children}
    </a>
  )
}
