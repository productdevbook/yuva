import { useMutation, useQueryClient } from "@tanstack/react-query"

import { api, unwrap, type Me } from "@/lib/api"
import type { components } from "@/lib/schema.gen"
import { meKey, useSession } from "@/lib/session"
import { browserZone } from "@/lib/zones"

export type MeUpdate = components["schemas"]["MeUpdate"]
export type QuietHours = components["schemas"]["QuietHours"]

export function useMyZone() {
  return useSession().me.person.time_zone ?? browserZone()
}

export function useUpdateMe() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: MeUpdate) => unwrap(api.PATCH("/v1/me", { body })),
    onSuccess: (me: Me) => qc.setQueryData(meKey, me),
  })
}

export function useSetAvatar() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (file: File) =>
      unwrap(
        api.PUT("/v1/me/avatar", {
          body: { file: file as unknown as string },
          bodySerializer: () => {
            const form = new FormData()
            form.append("file", file, file.name)
            return form
          },
        })
      ),
    onSuccess: (me: Me) => {
      qc.setQueryData(meKey, me)
      void qc.invalidateQueries({ predicate: (q) => q.queryKey.includes("members") })
    },
  })
}

export function useRemoveAvatar() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => unwrap(api.DELETE("/v1/me/avatar")),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: meKey })
      void qc.invalidateQueries({ predicate: (q) => q.queryKey.includes("members") })
    },
  })
}
