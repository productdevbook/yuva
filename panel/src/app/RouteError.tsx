import { Trans } from "@lingui/react/macro"

import { EmptyPage } from "@/components/EmptyPage"
import { Button } from "@/components/ui/button"
import { LoadError } from "@/lib/lazy"

const CHUNK_FAILED = 503

export function RouteError({ error }: { error: unknown }) {
  const { status, message } = (error ?? {}) as { status?: number; message?: string }
  const load = error instanceof LoadError || status === CHUNK_FAILED
  return (
    <div className="flex min-h-svh flex-col">
      <EmptyPage
        title={load ? <Trans>This page could not be loaded</Trans> : <Trans>Something went wrong</Trans>}
        text={load ? <Trans>Check your connection, then reload.</Trans> : message}
        action={
          <Button onClick={() => location.reload()}>
            <Trans>Reload</Trans>
          </Button>
        }
      />
    </div>
  )
}
