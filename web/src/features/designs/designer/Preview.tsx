import { Trans, useLingui } from "@lingui/react/macro"
import { LoaderIcon, TriangleAlertIcon } from "lucide-react"
import { useLayoutEffect, useRef, useState } from "react"

import { ErrorLine, Notice } from "@/components/common"
import { MailFrame } from "@/components/common/MailFrame"
import { cn } from "@/lib/utils"

function Fitted({ html, width, dark, title }: { html: string; width: number; dark: boolean; title: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setScale(Math.min(1, el.clientWidth / width))
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [width])
  return (
    <div ref={box} className="w-full overflow-hidden" data-testid="preview-fitted">
      <div style={{ width, zoom: scale }}>
        <MailFrame html={html} width={width} dark={dark} title={title} />
      </div>
    </div>
  )
}

export function Preview({
  phone,
  dark,
  html,
  loading,
  error,
  stale,
  fit,
}: {
  fit?: number
  phone: boolean
  dark: boolean
  html: string | undefined
  loading: boolean
  error: unknown
  stale: boolean
}) {
  const { t } = useLingui()
  return (
    <div
      className={cn("flex min-h-full flex-col items-center px-4 py-6", dark ? "bg-device-screen" : "bg-surface")}
      data-testid={`preview-${phone ? "phone" : "desktop"}`}
      data-dark={dark || undefined}
    >
      {error ? (
        <Notice tone="danger" icon={TriangleAlertIcon} className="mb-4 w-full max-w-xl">
          <ErrorLine error={error} />
        </Notice>
      ) : null}
      {html ? (
        <div
          className={cn(
            "relative w-full transition-opacity",
            phone
              ? "w-97.75 max-w-full rounded-device border-8 border-device bg-device shadow-xl"
              : "max-w-240 overflow-hidden rounded-xl border shadow-sm",
            stale && "opacity-70"
          )}
        >
          <div className={cn("overflow-hidden", phone && "rounded-device-screen")}>
            {fit ? (
              <Fitted html={html} width={fit} dark={dark} title={t`Preview`} />
            ) : (
              <MailFrame html={html} dark={dark} title={t`Preview`} />
            )}
          </div>
        </div>
      ) : loading ? (
        <div className="flex flex-1 items-center gap-2 text-body text-faint">
          <LoaderIcon className="size-4 animate-spin" />
          <Trans>Rendering the mail…</Trans>
        </div>
      ) : null}
      {html && stale && (
        <span className="fixed bottom-6 inline-flex items-center gap-1.5 rounded-full bg-foreground px-3 py-1.5 text-caption text-background shadow-lg">
          <LoaderIcon className="size-3 animate-spin" />
          <Trans>Updating…</Trans>
        </span>
      )}
    </div>
  )
}
