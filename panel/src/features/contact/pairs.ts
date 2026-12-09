import { useLingui } from "@lingui/react/macro"
import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { useMemo } from "react"

import { duplicatesKey } from "@/features/contact/queries"
import { api, unwrap, type Contact } from "@/lib/api"
import type { components } from "@/lib/schema.gen"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

type Duplicate = components["schemas"]["ContactDuplicate"]
export type DuplicatePerson = Duplicate["a"]
export type Pair = Duplicate & { key: string }

type Ranked = { id: string; activity?: Contact["activity"] }

export function mergeLink(a: Ranked, b: Ranked) {
  const [keep, gone] = (b.activity?.conversations ?? 0) > (a.activity?.conversations ?? 0) ? [b, a] : [a, b]
  return `/contacts/${keep.id}/merge/${gone.id}`
}

export function useDuplicates() {
  const qc = useQueryClient()
  const { workspaceId: ws, canManage } = useSession()
  const key = duplicatesKey(ws)
  const query = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) =>
      unwrap(api.GET("/v1/contacts/duplicates", { params: { query: { cursor: pageParam, limit: 50 } } })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
    enabled: canManage,
    staleTime: 60_000,
  })
  const pairs = useMemo(
    () => query.data?.pages.flatMap((p) => p.items.map((d): Pair => ({ ...d, key: `${d.a.id}:${d.b.id}` }))) ?? [],
    [query.data]
  )
  const change = useMutation({
    mutationFn: ({ pair, dismissed }: { pair: Pair; dismissed: boolean }) =>
      unwrap(
        dismissed
          ? api.PUT("/v1/contacts/duplicates/dismissals", { body: { a: pair.a.id, b: pair.b.id } })
          : api.DELETE("/v1/contacts/duplicates/dismissals", { params: { query: { a: pair.a.id, b: pair.b.id } } })
      ),
    onMutate: ({ pair, dismissed }) => {
      if (!dismissed) return
      qc.setQueryData<typeof query.data>(key, (old) =>
        old
          ? {
              ...old,
              pages: old.pages.map((p) => ({
                ...p,
                items: p.items.filter((d) => d.a.id !== pair.a.id || d.b.id !== pair.b.id),
              })),
            }
          : old
      )
    },
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })
  const { t } = useLingui()
  const dismiss = (pair: Pair) =>
    change.mutate(
      { pair, dismissed: true },
      { onSuccess: () => toast(t`You are not asked about them again`, () => change.mutate({ pair, dismissed: false })) }
    )
  return {
    query,
    dismiss,
    pairs,
    more: !!query.data?.pages.at(-1)?.next_cursor,
    incomplete: !!query.data?.pages.at(-1)?.incomplete,
    change,
  }
}
