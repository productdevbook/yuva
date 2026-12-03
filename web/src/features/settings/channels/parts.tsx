import { SettingsGroup } from "@/components/common/SettingsGroup"

export function FieldError({ children, id }: { children?: React.ReactNode; id: string }) {
  if (!children) return null
  return (
    <p id={id} role="alert" className="text-caption text-bad">
      {children}
    </p>
  )
}

export function FormBlock({
  title,
  action,
  children,
  "data-testid": testId,
}: {
  title: React.ReactNode
  action?: React.ReactNode
  children: React.ReactNode
  "data-testid"?: string
}) {
  return (
    <SettingsGroup plain title={title} action={action} className="border-t pt-5" testId={testId}>
      {children}
    </SettingsGroup>
  )
}
