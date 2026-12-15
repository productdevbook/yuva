import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, SendIcon } from "lucide-react"

import { MenuButton } from "@/components/MenuButton"
import { useLaterTime } from "@/components/useLaterTime"
import { Button } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ui/button-group"
import type { Reply } from "@/features/conversation/composer/useReply"
import { useCurrent } from "@/features/conversation/current"
import { lazy } from "@/lib/lazy"
import { alt, mod } from "@/lib/shortcuts"

const SendItems = lazy(() =>
  import("@/features/conversation/composer/SendItems").then((m) => ({ default: m.SendItems }))
)

export function SendButtons({
  reply,
  fallback,
  onSend,
  open,
  onOpenChange,
}: {
  reply: Reply
  fallback?: { to?: string }
  onSend: (close: boolean) => void
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useLingui()
  const { c, actions } = useCurrent()
  const { mailing, send, problem } = reply
  const later = useLaterTime({
    title: <Trans>Send later</Trans>,
    confirm: <Trans>Schedule</Trans>,
    onPick: (at) => void send(false, at),
  })
  const sendKeys = actions.chat ? "Enter" : `${mod}⇧↵`
  return (
    <>
      <ButtonGroup aria-label={t`Send`} className="max-sm:ml-auto">
        <Button disabled={!!problem} onClick={() => onSend(false)} title={t`Send (${sendKeys})`}>
          {fallback && !fallback.to ? <Trans>Send to chat</Trans> : <Trans>Send</Trans>}
          <SendIcon data-icon="inline-end" />
        </Button>
        <MenuButton
          open={open}
          onOpenChange={onOpenChange}
          side="top"
          align="end"
          className="w-64"
          button={
            <Button
              disabled={!!problem}
              size="icon"
              className="border-l-primary-foreground/30"
              aria-label={t`More ways to send`}
              title={`${t`More ways to send`} (${alt}↵)`}
            >
              <ChevronDownIcon />
            </Button>
          }
        >
          <SendItems feedback={c.kind === "feedback"} onDone={() => onSend(true)} later={mailing && later.items} />
        </MenuButton>
      </ButtonGroup>
      {later.dialog}
    </>
  )
}
