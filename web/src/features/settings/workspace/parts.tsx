import { SettingsGroup } from "@/components/common/SettingsGroup"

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
