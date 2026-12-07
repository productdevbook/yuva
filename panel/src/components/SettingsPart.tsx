import { cn } from "@/lib/utils"

export function SettingsPart({
  title,
  text,
  rows,
  danger,
  children,
}: {
  title: React.ReactNode
  text?: React.ReactNode
  rows?: boolean
  danger?: boolean
  children?: React.ReactNode
}) {
  return (
    <section className="flex flex-col gap-4 border-t pt-8 first:border-t-0 first:pt-0">
      <div className="flex flex-col gap-1">
        <h2 className={cn("font-medium", danger && "text-destructive")}>{title}</h2>
        {text && <p className="text-sm text-muted-foreground">{text}</p>}
      </div>
      {rows ? <div className="flex flex-col divide-y">{children}</div> : children}
    </section>
  )
}
