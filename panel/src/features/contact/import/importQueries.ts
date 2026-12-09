import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { isRunning } from "@/features/broadcasts/importQueries"
import { api, unwrap, type ListImport, type ListImportColumnMapping } from "@/lib/api"
import { saveDownload } from "@/lib/download"
import { useSession } from "@/lib/session"

function importsKey(ws: string) {
  return ["ws", ws, "contact-imports"] as const
}

export function useContactImports() {
  const { workspaceId: ws } = useSession()
  return useInfiniteQuery({
    queryKey: importsKey(ws),
    queryFn: ({ pageParam }) =>
      unwrap(api.GET("/v1/contact-imports", { params: { query: { cursor: pageParam, limit: 20 } } })),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor,
  })
}

export function useContactImport(id: string) {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: [...importsKey(ws), "one", id],
    queryFn: () => unwrap(api.GET("/v1/contact-imports/{importId}", { params: { path: { importId: id } } })),
    refetchInterval: (q) => (q.state.data && isRunning(q.state.data.state) ? 2000 : false),
  })
}

function usePut() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return (i: ListImport) => {
    qc.setQueryData([...importsKey(ws), "one", i.id], i)
    void qc.invalidateQueries({ queryKey: importsKey(ws), exact: true })
  }
}

export function useUploadContactImport() {
  const put = usePut()
  return useMutation({
    mutationFn: (file: File) =>
      unwrap(
        api.POST("/v1/contact-imports", {
          body: { file: file as unknown as string },
          bodySerializer: () => {
            const form = new FormData()
            form.append("file", file)
            return form
          },
        })
      ),
    onSuccess: put,
  })
}

export function useRemapContactImport(id: string) {
  const put = usePut()
  return useMutation({
    mutationFn: (columns: ListImportColumnMapping[]) =>
      unwrap(api.PATCH("/v1/contact-imports/{importId}", { params: { path: { importId: id } }, body: { columns } })),
    onSuccess: put,
  })
}

export function useStartContactImport(id: string) {
  const put = usePut()
  return useMutation({
    mutationFn: () => unwrap(api.POST("/v1/contact-imports/{importId}/start", { params: { path: { importId: id } } })),
    onSuccess: put,
  })
}

export function useCancelContactImport(id: string) {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: () => unwrap(api.DELETE("/v1/contact-imports/{importId}", { params: { path: { importId: id } } })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: importsKey(ws) }),
  })
}

export function downloadContactErrors(i: ListImport) {
  return saveDownload(
    api.GET("/v1/contact-imports/{importId}/errors", { params: { path: { importId: i.id } }, parseAs: "blob" }),
    `refused-${i.filename.replace(/\.csv$/i, "")}.csv`
  )
}
