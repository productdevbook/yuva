import { Suspense } from "react"

import type { EmailHtml as Frame } from "@/components/mail/EmailHtml"
import { knownHeight } from "@/lib/emailParts"
import { lazy } from "@/lib/lazy"

const EmailHtml = lazy(() => import("@/components/mail/EmailHtml").then((m) => ({ default: m.EmailHtml })))

export function MailHtml(props: React.ComponentProps<typeof Frame>) {
  const height = (props.heightKey && knownHeight(props.heightKey)) || (props.initialHeight ?? 40)
  return (
    <Suspense fallback={<div style={{ height }} />}>
      <EmailHtml {...props} />
    </Suspense>
  )
}
