import { Trans } from "@lingui/react/macro"
import { LockIcon, MessageCircleIcon, SendIcon } from "lucide-react"

export function SitePreview({
  name,
  color,
  host,
  live,
  typed,
  children,
}: {
  name: string
  color: string
  host: string
  live: boolean
  typed?: string
  children?: React.ReactNode
}) {
  const shown = name || "—"
  return (
    <div className="overflow-hidden rounded-xl border bg-background shadow-xs">
      <div aria-hidden className="flex items-center gap-2 border-b bg-band px-3 py-2">
        <span className="flex gap-1">
          <span className="size-2 rounded-full bg-border" />
          <span className="size-2 rounded-full bg-border" />
          <span className="size-2 rounded-full bg-border" />
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md border bg-background px-2 py-0.5 text-xs text-muted-foreground">
          <LockIcon className="size-3 shrink-0" />
          <span className="truncate">{host}</span>
        </span>
      </div>
      <div className="relative flex min-h-[26rem] flex-col">
        <div aria-hidden className="flex items-center gap-2 border-b px-5 py-3 text-sm font-medium">
          <span
            className="grid size-5 place-items-center rounded-sm text-[11px]"
            style={{ background: `color-mix(in oklab, ${color} 20%, var(--background))`, color }}
          >
            {[...shown][0]?.toLocaleUpperCase()}
          </span>
          {shown}
        </div>
        <div aria-hidden className="flex flex-col gap-2 p-5">
          <span className="h-3 w-3/4 rounded-full bg-muted" />
          <span className="h-3 w-1/2 rounded-full bg-muted" />
          <span className="mt-3 h-7 w-28 rounded-md" style={{ background: color }} />
        </div>
        {children ?? (
          <div
            aria-hidden
            className="absolute end-4 bottom-4 flex w-[min(18rem,calc(100%-2rem))] flex-col items-end gap-3"
          >
            <div className="flex w-full flex-col overflow-hidden rounded-xl border bg-background text-sm shadow-lg">
              <div className="flex flex-col gap-1 px-4 py-3 text-white" style={{ background: color }}>
                <span className="font-medium">{shown}</span>
                <span className="text-xs opacity-90">
                  {live ? <Trans>● Online</Trans> : <Trans>We reply as soon as we can</Trans>}
                </span>
              </div>
              <div className="min-h-24 p-3">
                <p className="w-fit max-w-[85%] rounded-lg border bg-band px-3 py-2 text-xs">
                  <Trans>Send us a message; our reply shows up here.</Trans>
                </p>
                {typed && (
                  <p
                    className="ms-auto mt-2 w-fit max-w-[85%] rounded-lg px-3 py-2 text-xs text-white"
                    style={{ background: color }}
                  >
                    {typed}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 border-t px-3 py-2 text-xs text-muted-foreground">
                <span className="flex-1">
                  <Trans>Message</Trans>
                </span>
                <span className="grid size-6 place-items-center rounded-full text-white" style={{ background: color }}>
                  <SendIcon className="size-3" />
                </span>
              </div>
            </div>
            <span
              className="grid size-11 place-items-center rounded-full text-white shadow-md"
              style={{ background: color }}
            >
              <MessageCircleIcon className="size-5" />
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
