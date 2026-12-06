export function PageHeader({ title, children }: { title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="flex h-12 shrink-0 items-center gap-1 px-3">
      <h1 className="min-w-0 flex-1 truncate ps-1 font-medium">{title}</h1>
      {children}
    </header>
  )
}
