import type { UseQueryResult } from "@tanstack/react-query"

import { EmptyPage } from "@/components/EmptyPage"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"

export function Loaded<T>({
  query,
  empty,
  action,
  children,
}: {
  query: Pick<UseQueryResult<T>, "data" | "error" | "refetch">
  empty?: React.ReactNode
  action?: React.ReactNode
  children: (data: T) => React.ReactNode
}) {
  if (query.data === undefined)
    return query.error ? (
      <ListError error={query.error} onRetry={() => void query.refetch()} />
    ) : (
      <div aria-busy>
        <RowSkeletons count={3} />
      </div>
    )
  if (empty && Array.isArray(query.data) && query.data.length === 0) return <EmptyPage title={empty} action={action} />
  return children(query.data)
}
