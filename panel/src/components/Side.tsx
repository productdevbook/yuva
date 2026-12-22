export function Side({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return (
    <section data-side className="flex min-w-0 flex-col gap-3 p-4 text-sm">
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      {children}
    </section>
  )
}
