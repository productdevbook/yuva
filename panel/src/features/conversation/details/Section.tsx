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
    <section data-part={part} tabIndex={part ? -1 : undefined} className="flex flex-col gap-2 text-sm outline-none">
      <h3 className="font-semibold">{title}</h3>
      {children}
    </section>
  )
}
