import { useHotkeys } from "@/hooks/use-hotkeys"
import { BackButton } from "@/components/BackButton"
import { Page } from "@/components/Page"

export function SettingsFrame({
  title,
  from,
  onBack,
  children,
}: {
  title: React.ReactNode
  from: React.ReactNode
  onBack: () => void
  children: React.ReactNode
}) {
  useHotkeys({ Escape: onBack })
  return (
    <Page title={title} back={<BackButton onClick={onBack}>{from}</BackButton>}>
      <div className="flex max-w-2xl flex-col gap-8">{children}</div>
    </Page>
  )
}
