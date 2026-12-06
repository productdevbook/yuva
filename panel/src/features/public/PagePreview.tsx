import { Trans } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SheetPage } from "@/components/SheetPage"
import { Skeleton } from "@/components/ui/skeleton"

export function PagePreview({
  name,
  published,
  query,
  onClose,
}: {
  name: string
  published: boolean
  query: { data?: string; error: unknown; isPending: boolean }
  onClose: () => void
}) {
  return (
    <SheetPage title={<Trans>Preview</Trans>} onClose={onClose}>
      {!published && (
        <p className="text-sm text-muted-foreground">
          <Trans>The page is not published. Only your team sees this.</Trans>
        </p>
      )}
      <ErrorAlert error={query.error} />
      {query.isPending ? (
        <Skeleton className="min-h-0 flex-1" />
      ) : (
        query.data && (
          <iframe
            title={name}
            srcDoc={`<base target="_blank">${query.data}`}
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            className="min-h-0 w-full flex-1 rounded-lg border bg-white"
          />
        )
      )}
    </SheetPage>
  )
}
