import { Skeleton } from "@/components/ui/skeleton"

export function RowSkeletons({ count = 8 }: { count?: number }) {
  return Array.from({ length: count }, (_, i) => (
    <div key={i} aria-hidden className="flex gap-3 p-2.5">
      <Skeleton className="size-8 shrink-0 rounded-lg" />
      <div className="flex flex-1 flex-col gap-2 py-1">
        <Skeleton className="h-4 w-1/2" />
        <Skeleton className="h-4 w-full" />
      </div>
    </div>
  ))
}
