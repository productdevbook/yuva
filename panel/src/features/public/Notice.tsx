import { Alert, AlertDescription } from "@/components/ui/alert"

export function Notice({
  icon,
  actions,
  children,
}: {
  icon: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Alert>
      {icon}
      <AlertDescription className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="me-auto">{children}</span>
        {actions && <span className="flex flex-wrap gap-2">{actions}</span>}
      </AlertDescription>
    </Alert>
  )
}
