export function Section({
  title,
  part,
  children,
}: {
  title: React.ReactNode
  part?: string
  children: React.ReactNode
}) {
  return (
    <section
      data-part={part}
      tabIndex={part ? -1 : undefined}
      className="flex flex-col gap-2 border-t pt-4 text-sm outline-none first:border-t-0 first:pt-0"
    >
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      {children}
    </section>
  )
}
