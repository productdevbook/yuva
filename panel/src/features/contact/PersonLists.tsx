import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQuery } from "@tanstack/react-query"
import { Link } from "@hamur/adapter-react"

import { Box } from "@/components/Box"
import { ErrorAlert } from "@/components/ErrorAlert"
import { SubscriptionState } from "@/features/broadcasts/lists/SubscriptionState"
import { api, unwrap } from "@/lib/api"
import { saveDownload } from "@/lib/download"
import { useEnumText } from "@/lib/enums"
import { formatDate } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useErrorText } from "@/lib/errors"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

export function useConsentRecords(contactId: string) {
  const errorText = useErrorText()
  return useMutation({
    mutationFn: (format: "csv" | "json") =>
      saveDownload(
        api.GET("/v1/contacts/{contactId}/consent", {
          params: { path: { contactId }, query: { format } },
          parseAs: "blob",
        }),
        `consent-${contactId}.${format}`
      ),
    onError: (e) => toast(errorText(e)),
  })
}

export function PersonLists({ contactId }: { contactId: string }) {
  const { t, i18n } = useLingui()
  const { workspaceId: ws } = useSession()
  const text = useEnumText()
  const lists = useQuery({
    queryKey: keys.contactSubscriptions(ws, contactId),
    queryFn: () =>
      unwrap(api.GET("/v1/contacts/{contactId}/subscriptions", { params: { path: { contactId } } })).then(
        (r) => r.items
      ),
  })
  const items = lists.data ?? []
  return (
    <Box
      label={t`Newsletters`}
      title={<Trans>Newsletters</Trans>}
      note={lists.data ? i18n.number(items.length) : undefined}
    >
      {lists.error && (
        <div className="y-cb">
          <ErrorAlert error={lists.error} onRetry={() => void lists.refetch()} />
        </div>
      )}
      {items.map((s) => (
        <Link key={s.id} to={`/broadcasts/lists/${s.list.id}`} className="y-li">
          <span className="y-grow">
            <span className="y-t y-el block">{s.list.name}</span>
            <span className="y-sub y-el block" title={s.email}>
              {text.subscriptionSource[s.source]} · {formatDate(s.consent_at ?? s.created_at, i18n.locale)}
            </span>
          </span>
          <SubscriptionState state={s.state} />
        </Link>
      ))}
      {lists.data && items.length === 0 && (
        <div className="y-empty">
          <p>
            <Trans>Not on any list yet.</Trans>
          </p>
        </div>
      )}
    </Box>
  )
}
