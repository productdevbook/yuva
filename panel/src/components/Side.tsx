import { Box } from "@/components/Box"

export function Side({
  title,
  boxed,
  children,
}: {
  title: React.ReactNode
  boxed?: boolean
  children: React.ReactNode
}) {
  if (boxed)
    return (
      <Box title={title}>
        <div className="flex min-w-0 flex-col gap-3 p-4 text-sm">{children}</div>
      </Box>
    )
  return (
    <section data-side className="flex min-w-0 flex-col gap-3 p-4 text-sm">
      <h2 className="text-sm font-semibold text-ink">{title}</h2>
      {children}
    </section>
  )
}
