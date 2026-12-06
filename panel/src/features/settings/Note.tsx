import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

export function Note({
  title,
  danger,
  children,
}: {
  title?: React.ReactNode
  danger?: boolean
  children?: React.ReactNode
}) {
  return (
    <Alert variant={danger ? "destructive" : "default"} role={danger ? "alert" : "status"}>
      {title && <AlertTitle>{title}</AlertTitle>}
      {children && <AlertDescription className="flex flex-col items-start gap-2">{children}</AlertDescription>}
    </Alert>
  )
}

export function OutLink({
  href,
  variant = "outline",
  children,
}: {
  href: string
  variant?: "outline" | "ghost"
  children: React.ReactNode
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className={cn(buttonVariants({ variant }), "self-start no-underline!")}
    >
      {children}
    </a>
  )
}
