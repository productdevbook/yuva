import { Skeleton } from "@/components/ui/skeleton"

export function ListSkeleton({ rows = 6 }: { rows?: number }) {
  return Array.from({ length: rows }, (_, i) => (
    <div key={i} className="flex gap-2.5 px-4 py-3" aria-hidden>
      <Skeleton className="size-6.5 shrink-0 rounded-full" />
      <span className="flex grow flex-col gap-1.75">
        <Skeleton className="h-2.5 w-1/2" />
        <Skeleton className="h-2.25 w-4/5" />
        <Skeleton className="h-2 w-2/5" />
      </span>
    </div>
  ))
}
