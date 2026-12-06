import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, ClockIcon } from "lucide-react"
import { useState } from "react"

import { PickTimeDialog, SendLaterMenu, SendLaterTimes } from "@/components/common/SendLater"
import { alt, mod } from "@/components/common/shortcuts"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { Reply } from "@/features/conversation/composer/useReply"
import { useCurrent } from "@/features/conversation/current"

export function SendButtons({
  reply,
  fallback,
  open,
  onOpenChange,
}: {
  reply: Reply
  fallback?: { to?: string }
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useLingui()
  const { c, actions } = useCurrent()
  const [custom, setCustom] = useState(false)
  const { ready, mailing, send } = reply
  const sendKeys = actions.chat ? "Enter" : `${mod}⇧↵`
  const laterKey = `${alt}↵`
  return (
    <div role="group" aria-label={t`Send`} className="flex">
      <Button
        variant="primary"
        size="action"
        className="rounded-e-none"
        onClick={() => void send(false)}
        disabled={!ready}
        title={t`Send (${sendKeys})`}
        data-testid="composer-send"
      >
        {fallback?.to ? <Trans>Send e-mail</Trans> : fallback ? <Trans>Send to chat</Trans> : <Trans>Send</Trans>}
      </Button>
      <DropdownMenu open={open} onOpenChange={onOpenChange}>
        <DropdownMenuTrigger
          render={
            <Button
              variant="primary"
              size="icon-bar-tall"
              className="rounded-s-none border-s-primary-foreground/30"
              disabled={!ready}
              aria-label={t`More ways to send`}
              title={mailing ? t`More ways to send (${laterKey})` : t`More ways to send`}
              data-testid="composer-send-menu"
            />
          }
        >
          <ChevronDownIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top" align="end" className="w-70 max-w-viewport">
          <DropdownMenuItem onClick={() => void send(true)} data-testid="composer-send-close">
            <span className="flex-1">
              {c.kind === "feedback" ? <Trans>Reply and resolve</Trans> : <Trans>Send and close</Trans>}
            </span>
            <DropdownMenuShortcut>{`${mod}↵`}</DropdownMenuShortcut>
          </DropdownMenuItem>
          {mailing && (
            <>
              <DropdownMenuSeparator />
              <SendLaterTimes onPick={(at) => void send(false, at)} onCustom={() => setCustom(true)} />
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {custom && (
        <PickTimeDialog
          open
          onOpenChange={setCustom}
          title={<Trans>Send later</Trans>}
          confirm={<Trans>Schedule</Trans>}
          onPick={(at) => void send(false, at)}
        />
      )}
    </div>
  )
}

export function EditButtons({ reply }: { reply: Reply }) {
  const { editing, canSaveEdit, leaveEdit, saveEdit } = reply
  return (
    <>
      <Button variant="plain" size="action" onClick={leaveEdit} data-testid="composer-edit-cancel">
        <Trans>Cancel</Trans>
      </Button>
      <SendLaterMenu
        trigger={<Button variant="line" size="action" disabled={!canSaveEdit} data-testid="composer-edit-time" />}
        title={<Trans>Change the time</Trans>}
        confirm={<Trans>Save and reschedule</Trans>}
        initial={editing?.scheduled_at ? new Date(editing.scheduled_at) : undefined}
        onPick={saveEdit}
      >
        <ClockIcon className="phone:hidden" />
        <Trans>Change time</Trans>
      </SendLaterMenu>
      <Button
        variant="primary"
        size="action"
        onClick={() => saveEdit()}
        disabled={!canSaveEdit}
        data-testid="composer-edit-save"
      >
        <Trans>Save</Trans>
      </Button>
    </>
  )
}
