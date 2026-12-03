import { cn } from "@/lib/utils"

export function Overline({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h3 className={cn("eyebrow", className)}>{children}</h3>
}
