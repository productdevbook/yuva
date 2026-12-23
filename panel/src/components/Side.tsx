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
        <div className="y-cb flex min-w-0 flex-col gap-3">{children}</div>
      </Box>
    )
  return (
    <section data-side className="y-sec">
      <h3>{title}</h3>
      <div className="flex min-w-0 flex-col gap-3 p-4">{children}</div>
    </section>
  )
}
