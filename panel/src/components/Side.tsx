export function Side({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-3 border-t pt-5 text-sm first:border-t-0 first:pt-0">
      <h2 className="text-xs font-semibold text-muted-foreground">{title}</h2>
      {children}
    </section>
  )
}
