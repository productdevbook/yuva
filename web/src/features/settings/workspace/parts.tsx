import { SettingsGroup } from "@/components/common/SettingsGroup"
import { cn } from "@/lib/utils"

export function Sec({
  id,
  title,
  description,
  pill,
  tone,
  children,
}: {
  id: string
  title: React.ReactNode
  description?: React.ReactNode
  pill?: React.ReactNode
  tone?: "danger"
  children: React.ReactNode
}) {
  return (
    <SettingsGroup
      plain
      id={id}
      title={title}
      description={description}
      action={pill}
      tone={tone}
      className="scroll-mt-4"
    >
      {children}
    </SettingsGroup>
  )
}

export const secCard =
  "overflow-hidden rounded-card border bg-card in-data-flat:rounded-none in-data-flat:border-x-0 in-data-flat:border-hairline in-data-flat:bg-transparent"

export function SecBody({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex flex-col gap-4 p-5 in-data-flat:px-1 @max-detail:p-4", className)}>{children}</div>
}
