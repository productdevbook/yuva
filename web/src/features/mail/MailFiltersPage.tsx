import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { useCallback, useEffect } from "react"
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router"

import { toast } from "@/components/common"
import { DetailLayout } from "@/components/common/DetailLayout"
import { usePhoneBackTarget } from "@/components/shell/PhoneBackBar"
import { useErrorText } from "@/components/common/text"
import { PageHeader } from "@/components/shell/PageHeader"
import { ProductCrumb } from "@/components/shell/ProductCrumb"
import { useFilterAccess, useFilterInboxes } from "@/features/mail/folders"
import { RuleList } from "@/features/settings/automation/RuleList"
import { api, unwrap } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

function useSuggestion(messageId: string | null, onError: () => void) {
  const errorText = useErrorText()
  const { workspaceId: ws } = useSession()
  const suggestion = useQuery({
    queryKey: ["ws", ws, "filter-suggestion", messageId],
    queryFn: () =>
      unwrap(
        api.GET("/v1/messages/{messageId}/filter-suggestion", { params: { path: { messageId: messageId ?? "" } } })
      ),
    enabled: !!messageId,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })
  useEffect(() => {
    if (!suggestion.error) return
    toast(errorText(suggestion.error))
    onError()
  }, [suggestion.error, errorText, onError])
  return messageId ? suggestion.data : undefined
}

export function MailFiltersPage() {
  const { t } = useLingui()
  const { box = "" } = useParams()
  const loading = useInboxes().isPending
  const navigate = useNavigate()
  const inboxes = useFilterInboxes()
  const allowed = useFilterAccess(box)
  const inbox = inboxes.find((i) => i.id === box)
  const [params, setParams] = useSearchParams()
  const messageId = params.get("message")
  const clear = useCallback(() => setParams({}, { replace: true }), [setParams])
  const prefill = useSuggestion(messageId, clear)
  const back = `/inbox?product=${box}`
  usePhoneBackTarget({ to: back, label: t`Inbox` })
  if (loading) return null
  if (!inbox || !allowed) return <Navigate to="/inbox" replace />
  return (
    <RuleList key={box} inboxId={box} filter prefill={prefill} onPrefillClose={clear}>
      {({ add, count, rules }) => (
        <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid="mail-filters">
          <PageHeader
            crumbs={[{ label: inbox.name, to: back }, { label: t`Filters` }]}
            actions={
              <>
                {count}
                {inboxes.length > 1 && (
                  <ProductCrumb
                    products={inboxes.map((i) => ({ id: i.id, name: i.name, color: i.branding.color ?? "" }))}
                    value={box}
                    onChange={(id) => navigate(`/mail/${id}/filters`)}
                  />
                )}
              </>
            }
            primary={add}
          />
          <div className="flex min-h-0 min-w-0 flex-1">
            <DetailLayout>
              <p className="m-0 text-small text-muted-foreground">
                <Trans>
                  A filter looks at every mail that arrives here and stars, archives, trashes, labels or hands it to a
                  member. Filters run in the order of this list.
                </Trans>
              </p>
              {rules}
            </DetailLayout>
          </div>
        </div>
      )}
    </RuleList>
  )
}
