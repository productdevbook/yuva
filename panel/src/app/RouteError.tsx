import { Trans } from "@lingui/react/macro"
import { useRouteError } from "react-router"

import { EmptyPage } from "@/components/EmptyPage"
import { Button } from "@/components/ui/button"
import { LoadError } from "@/lib/lazy"

export function RouteError() {
  const error = useRouteError()
  const load = error instanceof LoadError
  return (
    <div className="flex min-h-svh flex-col">
      <EmptyPage
        title={load ? <Trans>This page could not be loaded</Trans> : <Trans>Something went wrong</Trans>}
        text={
          load ? <Trans>Check your connection, then reload.</Trans> : error instanceof Error ? error.message : undefined
        }
        action={
          <Button onClick={() => location.reload()}>
            <Trans>Reload</Trans>
          </Button>
        }
      />
    </div>
  )
}
