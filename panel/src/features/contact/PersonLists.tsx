import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQuery } from "@tanstack/react-query"
import { Link } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Side } from "@/features/contact/Side"
import { api, unwrap } from "@/lib/api"
import { saveDownload } from "@/lib/download"
import { useEnumText } from "@/lib/enums"
import { formatDate } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function PersonLists({ contactId, boxed }: { contactId: string; boxed?: boolean }) {
  const { i18n } = useLingui()
  const { workspaceId: ws, canManage } = useSession()
  const text = useEnumText()
  const lists = useQuery({
    queryKey: keys.contactSubscriptions(ws, contactId),
    queryFn: () =>
      unwrap(api.GET("/v1/contacts/{contactId}/subscriptions", { params: { path: { contactId } } })).then(
        (r) => r.items
      ),
  })
  const save = useMutation({
    mutationFn: (format: "csv" | "json") =>
      saveDownload(
        api.GET("/v1/contacts/{contactId}/consent", {
          params: { path: { contactId }, query: { format } },
          parseAs: "blob",
        }),
        `consent-${contactId}.${format}`
      ),
  })
  if (!lists.error && !lists.data?.length) return null
  return (
    <Side boxed={boxed} title={<Trans>Newsletters</Trans>}>
      <ErrorAlert error={lists.error ?? save.error} />
      <ul className="flex flex-col gap-2">
        {lists.data?.map((s) => (
          <li key={s.id} className="flex flex-col">
            <Link to={`/broadcasts/lists/${s.list.id}`} className="truncate font-medium hover:underline">
              {s.list.name}
            </Link>
            <span className="truncate text-muted-foreground" title={s.email}>
              {text.subscription[s.state]} · {formatDate(s.updated_at, i18n.locale)}
            </span>
          </li>
        ))}
      </ul>
      {canManage && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">
            <Trans>Consent records</Trans>
          </span>
          {(["csv", "json"] as const).map((format) => (
            <Button
              key={format}
              variant="outline"
              size="xs"
              disabled={save.isPending}
              onClick={() => save.mutate(format)}
            >
              {format.toUpperCase()}
            </Button>
          ))}
        </div>
      )}
    </Side>
  )
}
