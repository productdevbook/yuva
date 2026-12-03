import { Trans, useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import { useCallback, useEffect } from "react"
import { Navigate, useParams, useSearchParams } from "react-router"

import { toast } from "@/components/common"
import { DetailLayout } from "@/components/common/DetailLayout"
import { NavPane } from "@/components/common/ListDetail"
import { usePhoneBackTarget } from "@/components/shell/PhoneBackBar"
import { useErrorText } from "@/components/common/text"
import { PageHeader } from "@/components/shell/PageHeader"
import { mailPath, useFilterAccess, useMailInboxes } from "@/features/mail/folders"
import { MailNav } from "@/features/mail/MailNav"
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
  const inboxes = useMailInboxes()
  const allowed = useFilterAccess(box)
  const inbox = inboxes.find((i) => i.id === box)
  const [params, setParams] = useSearchParams()
  const messageId = params.get("message")
  const clear = useCallback(() => setParams({}, { replace: true }), [setParams])
  const prefill = useSuggestion(messageId, clear)
  usePhoneBackTarget({ to: mailPath(box, "inbox"), label: t`Mail` })
  if (loading) return null
  if (!inbox || !allowed) return <Navigate to="/mail" replace />
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background" data-testid="mail-filters">
      <PageHeader crumbs={[{ label: inbox.name, to: mailPath(box, "inbox") }, { label: t`Filters` }]} />
      <div className="flex min-h-0 min-w-0 flex-1">
        <NavPane label={t`Team mail`}>
          <MailNav box={box} folder="inbox" onFilters />
        </NavPane>
        <DetailLayout>
          <RuleList
            inboxId={box}
            filter
            prefill={prefill}
            onPrefillClose={clear}
            intro={
              <Trans>
                A filter looks at every mail that arrives here and stars, archives, trashes, labels or hands it to a
                member. Filters run in the order of this list.
              </Trans>
            }
          />
        </DetailLayout>
      </div>
    </div>
  )
}
