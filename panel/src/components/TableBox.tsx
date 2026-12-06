export function TableBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-lg border [&_tbody_tr:last-child]:border-b-0 [&_td:first-child]:ps-4 [&_td:last-child]:pe-4 [&_th]:h-10 [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground [&_th:first-child]:ps-4 [&_th:last-child]:pe-4 [&_thead]:bg-band">
      {children}
    </div>
  )
}
