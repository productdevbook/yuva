import { Trans, useLingui } from "@lingui/react/macro"
import { useLayoutEffect, useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { MailFrame } from "@/components/mail/MailFrame"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

const PHONE_WIDTH = 375

export function Preview({
  html,
  width,
  phone,
  dark,
  error,
  stale,
}: {
  html: string | undefined
  width: number
  phone: boolean
  dark: boolean
  error: unknown
  stale: boolean
}) {
  const { t } = useLingui()
  const box = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(0)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setRoom(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const wanted = phone ? PHONE_WIDTH : Math.max(width + 48, Math.min(room, 960))
  return (
    <div className="flex min-h-full flex-col items-center gap-4 bg-muted p-4 md:p-6">
      <ErrorAlert error={error} />
      <p role="status" className="sr-only">
        {stale && <Trans>Updating…</Trans>}
      </p>
      <div ref={box} className="flex w-full justify-center">
        {html ? (
          <div
            className={cn(
              "overflow-hidden rounded-xl border shadow-sm transition-opacity",
              phone && "rounded-3xl",
              stale && "opacity-60"
            )}
            style={{ zoom: room ? Math.min(1, room / wanted) : 1 }}
          >
            <MailFrame html={html} width={wanted} dark={dark} title={t`Preview`} />
          </div>
        ) : (
          !error && <Skeleton className="h-96 w-full max-w-xl" />
        )}
      </div>
    </div>
  )
}
