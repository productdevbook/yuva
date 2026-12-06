import { useLingui } from "@lingui/react/macro"

import { Skeleton } from "@/components/ui/skeleton"

export function Loading() {
  const { t } = useLingui()
  return (
    <div role="status" aria-label={t`Loading`} className="flex flex-col gap-6">
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Skeleton className="h-9 w-full max-w-md" />
            <Skeleton className="h-9 w-full max-w-lg" />
          </div>
          <Skeleton className="h-9 w-40" />
        </div>
        <div className="grid max-w-3xl grid-cols-3 gap-8">
          <Skeleton className="h-8" />
          <Skeleton className="h-8" />
          <Skeleton className="h-8" />
        </div>
      </div>
      <div className="grid gap-6 xl:grid-cols-5">
        <Skeleton className="h-88 rounded-xl xl:col-span-3" />
        <Skeleton className="h-88 rounded-xl xl:col-span-2" />
      </div>
    </div>
  )
}
