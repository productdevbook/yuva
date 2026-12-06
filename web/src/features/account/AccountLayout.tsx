import { Trans } from "@lingui/react/macro"
import { useEffect } from "react"

import { YuvaMark } from "@/components/common"
import { LanguageMenu } from "@/components/common/LanguageMenu"
import { Button } from "@/components/ui/button"
import { activate, i18n } from "@/i18n"
import { useMe } from "@/lib/session"
import { EmptyView } from "@/components/common/EmptyView"
import { PageHeader } from "@/components/shell/PageHeader"

export function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col bg-background" data-testid="account-layout">
      <PageHeader lead={<YuvaMark className="size-5 shrink-0" />} title="Yuva" actions={<LanguageMenu />} />
      <main className="pb-page-end mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pt-8 sm:px-6">{children}</main>
    </div>
  )
}

export function usePersonLocale() {
  const locale = useMe().data?.person.locale
  useEffect(() => {
    if (locale && locale !== i18n.locale) activate(locale)
  }, [locale])
}

export function Unreachable({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex min-h-svh flex-col bg-background">
      <EmptyView
        className="flex-1"
        title={<Trans>Could not reach the server</Trans>}
        action={
          <Button variant="ink" size="bar" onClick={onRetry}>
            <Trans>Try again</Trans>
          </Button>
        }
      />
    </div>
  )
}
