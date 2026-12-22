import { useLingui } from "@lingui/react/macro"
import { useQueryClient, type QueryClient } from "@tanstack/react-query"

import { api, unwrap } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { applyFollow, type LiveContext } from "@/lib/live"
import { toast } from "@/lib/toast"
import { useLiveContext } from "@/lib/workspace"

export function setFollow(qc: QueryClient, live: LiveContext, id: string, on: boolean) {
  applyFollow(qc, live, id, on)
  const path = { params: { path: { conversationId: id } } }
  const req = on
    ? unwrap(api.PUT("/v1/conversations/{conversationId}/follow", path))
    : unwrap(api.DELETE("/v1/conversations/{conversationId}/follow", path))
  return req.catch((err: unknown) => {
    applyFollow(qc, live, id, !on)
    throw err
  })
}

export function useFollow() {
  const { t } = useLingui()
  const errorText = useErrorText()
  const qc = useQueryClient()
  const live = useLiveContext()
  const fail = (err: unknown) => toast(errorText(err))
  return (id: string, on: boolean) =>
    void setFollow(qc, live, id, on).then(
      () =>
        toast(on ? t`You follow this conversation` : t`You no longer follow this conversation`, () =>
          setFollow(qc, live, id, !on).catch(fail)
        ),
      fail
    )
}
