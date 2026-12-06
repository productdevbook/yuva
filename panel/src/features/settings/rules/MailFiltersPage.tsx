import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { Navigate, useNavigate, useParams } from "react-router"

import { BackButton } from "@/components/BackButton"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Page } from "@/components/Page"
import { PickSelect } from "@/components/PickSelect"
import { useFilterInboxes } from "@/features/settings/rules/mail"
import { useRules } from "@/features/settings/rules/useRules"
import { useAddress } from "@/hooks/use-address"
import { useHotkeys } from "@/hooks/use-hotkeys"
import { api, unwrap, type Inbox } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

function Filters({ inbox, inboxes }: { inbox: Inbox; inboxes: Inbox[] }) {
  const { t } = useLingui()
  const navigate = useNavigate()
  const { workspaceId: ws } = useSession()
  const { params, set } = useAddress()
  const messageId = params.get("message") ?? ""
  const suggestion = useQuery({
    queryKey: ["ws", ws, "filter-suggestion", messageId],
    queryFn: () => unwrap(api.GET("/v1/messages/{messageId}/filter-suggestion", { params: { path: { messageId } } })),
    enabled: !!messageId,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
  const { list, add } = useRules({
    inboxId: inbox.id,
    prefill: messageId ? suggestion.data : undefined,
    onPrefillClose: () => set({ message: "" }),
  })
  const back = () => void navigate(`/inbox?product=${inbox.id}`)
  useHotkeys({ Escape: back })
  return (
    <Page
      title={<Trans>Filters</Trans>}
      back={<BackButton onClick={back}>{inbox.name}</BackButton>}
      actions={
        <>
          {inboxes.length > 1 && (
            <PickSelect
              label={t`Inbox`}
              value={inbox.id}
              options={inboxes.map((i) => [i.id, i.name])}
              onChange={(id) => void navigate(`/mail/${id}/filters`)}
            />
          )}
          {add}
        </>
      }
    >
      <div className="flex max-w-4xl flex-col gap-6">
        <p className="text-sm text-muted-foreground">
          <Trans>
            A filter looks at every mail that arrives here and stars, archives, trashes, labels or hands it to a member.
            Filters run in the order of this list.
          </Trans>
        </p>
        <ErrorAlert error={messageId && suggestion.error} />
        {list}
      </div>
    </Page>
  )
}

export function MailFiltersPage() {
  const { box } = useParams()
  const loading = useInboxes().isPending
  const inboxes = useFilterInboxes()
  const inbox = inboxes.find((i) => i.id === box)
  if (loading) return null
  return inbox ? <Filters key={inbox.id} inbox={inbox} inboxes={inboxes} /> : <Navigate to="/inbox" replace />
}
