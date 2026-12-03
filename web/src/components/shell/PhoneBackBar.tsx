import { ArrowLeftIcon, ChevronLeftIcon } from "lucide-react"
import { useEffect, useRef, useSyncExternalStore } from "react"
import { Link, type To } from "react-router"

import { Button } from "@/components/ui/button"
import { useIsMobile } from "@/hooks/use-media-query"
import { cn } from "@/lib/utils"

export function PhoneBackBar({
  label,
  to,
  onClick,
  className,
}: {
  label: string
  to?: To
  onClick?: () => void
  className?: string
}) {
  const inner = (
    <>
      <ChevronLeftIcon aria-hidden className="size-4 rtl:-scale-x-100" />
      <span className="min-w-0 truncate">{label}</span>
    </>
  )
  return (
    <div
      className={cn("flex h-11 shrink-0 items-center border-b border-hairline bg-background px-2", className)}
      data-testid="phone-back-bar"
    >
      <Button
        variant="ghost"
        size="bar"
        render={to !== undefined ? <Link to={to} onClick={onClick} /> : undefined}
        onClick={to === undefined ? onClick : undefined}
        className="max-w-full min-w-0 gap-1 px-1.5 text-foreground"
        data-testid="top-back"
      >
        {inner}
      </Button>
    </div>
  )
}

export function ShellBackBar() {
  const back = usePhoneBack()
  const mobile = useIsMobile()
  if (!back || !mobile) return null
  return <PhoneBackBar label={back.label} to={back.to} onClick={back.run} />
}

type PhoneBack = { label: string; to?: To; run: () => void }

let phoneBack: PhoneBack | undefined
const phoneBackListeners = new Set<() => void>()

function setPhoneBack(next: PhoneBack | undefined) {
  phoneBack = next
  phoneBackListeners.forEach((l) => l())
}

export function usePhoneBack() {
  return useSyncExternalStore(
    (l) => {
      phoneBackListeners.add(l)
      return () => phoneBackListeners.delete(l)
    },
    () => phoneBack
  )
}

export function usePhoneBackTarget(back?: { label: string; to?: To; onClick?: () => void }) {
  const latest = useRef(back)
  useEffect(() => {
    latest.current = back
  })
  const key = back ? `${JSON.stringify(back.to ?? null)}|${back.label}` : ""
  useEffect(() => {
    if (!key) return
    const { label, to } = latest.current!
    const mine: PhoneBack = { label, to, run: () => latest.current?.onClick?.() }
    setPhoneBack(mine)
    return () => {
      if (phoneBack === mine) setPhoneBack(undefined)
    }
  }, [key])
}

export function PageBackLink({
  to,
  label,
  className,
  testId,
}: {
  to: string
  label: string
  className?: string
  testId?: string
}) {
  usePhoneBackTarget({ to, label })
  return (
    <Link to={to} className={cn("max-md:hidden", className)} data-testid={testId}>
      <ArrowLeftIcon aria-hidden className="size-3.5 shrink-0 rtl:-scale-x-100" />
      {label}
    </Link>
  )
}
