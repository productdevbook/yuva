export function SettingsPart({
  title,
  text,
  children,
}: {
  title: React.ReactNode
  text?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <section className="flex flex-col gap-4 border-t pt-6 first:border-t-0 first:pt-0">
      <div className="flex flex-col gap-1">
        <h2 className="font-semibold">{title}</h2>
        {text && <p className="text-sm text-muted-foreground">{text}</p>}
      </div>
      {children}
    </section>
  )
}
