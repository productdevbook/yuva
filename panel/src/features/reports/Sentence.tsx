export function Sentence({ children }: { children: React.ReactNode }) {
  return <p className="text-base leading-relaxed text-pretty">{children}</p>
}

export function Value({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-md border bg-band px-1.5 py-px font-medium whitespace-nowrap tabular-nums">
      {children}
    </span>
  )
}
