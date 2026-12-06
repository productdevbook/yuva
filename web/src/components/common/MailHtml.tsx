import { lazy, Suspense } from "react"

import type { EmailHtml as Frame } from "@/components/common/EmailHtml"
import { knownHeight } from "@/components/common/emailParts"

const EmailHtml = lazy(() => import("@/components/common/EmailHtml").then((m) => ({ default: m.EmailHtml })))

export function MailHtml(props: React.ComponentProps<typeof Frame>) {
  const height = (props.heightKey && knownHeight(props.heightKey)) || (props.initialHeight ?? 40)
  return (
    <Suspense fallback={<div style={{ height }} />}>
      <EmailHtml {...props} />
    </Suspense>
  )
}
