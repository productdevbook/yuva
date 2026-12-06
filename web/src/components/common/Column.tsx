import { cn } from "@/lib/utils"
import { usePhoneBackTarget } from "@/components/shell/PhoneBackBar"

export function Pane({
  wide,
  testId,
  children,
  className,
}: {
  wide?: boolean
  testId?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <main className="pb-page-end min-h-0 flex-1 bg-background in-data-frame:overflow-y-auto" data-testid={testId}>
      <div
        className={cn(
          "mx-auto flex w-full flex-col gap-8 px-6 pt-6 phone:px-4 phone:pt-3",
          wide ? "max-w-5xl" : "max-w-form",
          className
        )}
      >
        {children}
      </div>
    </main>
  )
}

export function PaneBack({ to, label }: { to: string; label: string }) {
  usePhoneBackTarget({ to, label })
  return null
}
