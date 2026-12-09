import { Trans } from "@lingui/react/macro"
import { GlobeIcon } from "lucide-react"

import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Box } from "@/features/broadcasts/Box"
import { usePatchList } from "@/features/broadcasts/lists/queries"
import { ApiError, type MailingList } from "@/lib/api"
import { useSession } from "@/lib/session"

export function HostedPage({ list }: { list: MailingList }) {
  const { canManage } = useSession()
  const patch = usePatchList(list)
  const { enabled, url } = list.hosted_page
  const refused = patch.error instanceof ApiError && patch.error.code === "hosted_page_unavailable" ? patch.error : null
  return (
    <Box
      title={<Trans>Hosted sign-up page</Trans>}
      actions={
        canManage &&
        !list.archived_at && (
          <Button
            variant={enabled ? "outline" : "default"}
            size="sm"
            disabled={patch.isPending}
            onClick={() => {
              patch.reset()
              patch.mutate({ hosted_page: !enabled })
            }}
          >
            {enabled ? <Trans>Turn off</Trans> : <Trans>Turn on</Trans>}
          </Button>
        )
      }
    >
      <div className="flex max-w-2xl flex-col gap-3 p-4 text-sm">
        <p className="text-muted-foreground">
          <Trans>
            A page of its own for this list, with nothing to install. People always confirm by e-mail before they are
            subscribed, even when the list does not ask for it otherwise.
          </Trans>
        </p>
        {enabled && url && <CopyText value={url} />}
        {enabled && !list.public && (
          <Alert>
            <GlobeIcon className="text-warn" />
            <AlertDescription>
              <Trans>The list is private now, so the page shows nothing. Make it public in the settings.</Trans>
            </AlertDescription>
          </Alert>
        )}
        {refused && (
          <Alert>
            <GlobeIcon className="text-warn" />
            <AlertDescription>
              <p>
                <Trans>The page cannot be turned on yet.</Trans>
              </p>
              {refused.detail && <p>{refused.detail}</p>}
              <p className="text-muted-foreground">
                <Trans>It needs a public list that is not archived, and a channel that can send.</Trans>
              </p>
            </AlertDescription>
          </Alert>
        )}
        {!refused && <ErrorAlert error={patch.error} />}
      </div>
    </Box>
  )
}
