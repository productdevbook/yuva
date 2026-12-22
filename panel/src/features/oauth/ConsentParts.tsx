import { Plural, Trans } from "@lingui/react/macro"
import { ClockIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { AuthLayout } from "@/features/auth/AuthLayout"
import { useSwitchAccount } from "@/features/oauth/useAnswer"
import { useNow } from "@/hooks/use-now"

export function Leaving({ title }: { title: React.ReactNode }) {
  return (
    <AuthLayout
      context={window.location.host}
      icon={<Spinner className="size-6 text-primary" />}
      title={title}
      description={<Trans>You can close this tab and go back to the app.</Trans>}
    />
  )
}

export function ValidFor({ until }: { until: string }) {
  const now = useNow(30_000)
  const minutes = Math.max(0, Math.ceil((Date.parse(until) - now) / 60_000))
  return (
    <span className="me-auto flex items-center gap-1.5 text-sm text-muted-foreground">
      <ClockIcon className="size-4 shrink-0" />
      <Plural
        value={minutes}
        one="This request is valid # more minute."
        other="This request is valid # more minutes."
      />
    </span>
  )
}

export function ConsentFooter({ children }: { children: React.ReactNode }) {
  const switchAccount = useSwitchAccount()
  return (
    <>
      <span className="text-muted-foreground">{children}</span>
      <Button variant="ghost" onClick={() => void switchAccount()}>
        <Trans>Use another account</Trans>
      </Button>
    </>
  )
}
