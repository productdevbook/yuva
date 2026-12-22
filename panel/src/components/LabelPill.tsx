export function LabelPill({ name, color }: { name: string; color: string }) {
  return (
    <span className="inline-flex max-w-full shrink-0 items-center gap-1.5 rounded-full border px-2 text-xs leading-5 font-medium whitespace-nowrap">
      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: color }} />
      <span className="truncate">{name}</span>
    </span>
  )
}
