import { Trans } from "@lingui/react/macro"
import { useEffect } from "react"

import { EmptyPage } from "@/components/EmptyPage"
import { Button } from "@/components/ui/button"
import { activate, i18n } from "@/i18n"
import type { Me } from "@/lib/api"
import { useMe } from "@/lib/session"

export function Unreachable({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex min-h-svh flex-col">
      <EmptyPage
        title={<Trans>Could not reach the server</Trans>}
        action={
          <Button onClick={onRetry}>
            <Trans>Try again</Trans>
          </Button>
        }
      />
    </div>
  )
}

export function PersonGate({ signIn, children }: { signIn: React.ReactNode; children: (me: Me) => React.ReactNode }) {
  const me = useMe()
  const locale = me.data?.person.locale
  useEffect(() => {
    if (locale && locale !== i18n.locale) void activate(locale)
  }, [locale])
  if (me.isPending) return null
  if (me.error && !me.data) return <Unreachable onRetry={() => void me.refetch()} />
  return me.data ? children(me.data) : signIn
}
