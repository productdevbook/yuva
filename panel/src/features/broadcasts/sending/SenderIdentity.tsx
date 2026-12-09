import { Trans, useLingui } from "@lingui/react/macro"
import { MailIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { footerComplete } from "@/features/broadcasts/sending/senders"
import { AreaField, TextField } from "@/features/settings/inputs"
import { useSaveInbox } from "@/features/settings/products/inboxQueries"
import type { Inbox, InboxSender } from "@/lib/api"
import { toast } from "@/lib/toast"

type Key = keyof InboxSender
const KEYS: Key[] = ["legal_name", "postal_address", "registration", "contact"]

export function FooterPreview({ sender, list }: { sender: InboxSender; list?: string }) {
  const parts = KEYS.map((k) => sender[k]?.trim()).filter(Boolean)
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-band p-3 text-xs">
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <MailIcon className="size-3.5" />
        <Trans>Subscribers see this at the end of each broadcast</Trans>
      </span>
      <div className="flex flex-col gap-1 rounded-md border bg-background p-3 text-center text-muted-foreground">
        <span dir="auto">{parts.join(" · ")}</span>
        {list && (
          <span>
            <Trans>You get this e-mail because you subscribed to {list}.</Trans>
          </span>
        )}
        <span className="underline">
          <Trans>Unsubscribe</Trans> · <Trans>Preferences</Trans>
        </span>
      </div>
    </div>
  )
}

export function SenderIdentity({ inbox, list, onClose }: { inbox: Inbox; list?: string; onClose: () => void }) {
  const { t } = useLingui()
  const save = useSaveInbox(inbox)
  const [d, setD] = useState<Record<Key, string>>(
    () => Object.fromEntries(KEYS.map((k) => [k, inbox.sender[k] ?? ""])) as Record<Key, string>
  )
  const changed = KEYS.some((k) => d[k] !== (inbox.sender[k] ?? ""))
  const field = (k: Key) => ({
    id: `sender-${inbox.id}-${k}`,
    value: d[k],
    onChange: (v: string) => setD({ ...d, [k]: v }),
  })
  const name = inbox.name
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate(
          { sender: Object.fromEntries(KEYS.map((k) => [k, d[k].trim() || null])) },
          { onSuccess: () => toast(t`Sender saved`) }
        )
      }}
    >
      <p className="text-sm">
        <span className="font-medium">
          <Trans>{name}'s sender identity</Trans>
        </span>{" "}
        <span className="text-muted-foreground">
          <Trans>Yuva puts this in the footer of every broadcast from {name}.</Trans>
        </span>
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <TextField
          label={<Trans>Legal name</Trans>}
          hint={<Trans>Your company or your own name</Trans>}
          maxLength={200}
          {...field("legal_name")}
        />
        <AreaField
          label={<Trans>Postal address</Trans>}
          hint={<Trans>A real address where you receive post</Trans>}
          rows={2}
          maxLength={500}
          {...field("postal_address")}
        />
        <TextField
          label={
            <>
              <Trans>Registration</Trans>{" "}
              <span className="font-normal text-muted-foreground">
                <Trans>optional</Trans>
              </span>
            </>
          }
          maxLength={200}
          {...field("registration")}
        />
        <TextField
          label={<Trans>Contact</Trans>}
          hint={<Trans>An e-mail address, phone number or web address</Trans>}
          maxLength={320}
          {...field("contact")}
        />
      </div>
      <FooterPreview sender={d} list={list} />
      <ErrorAlert error={save.error} />
      <div className="flex flex-wrap items-center gap-2">
        <span className="me-auto text-xs text-muted-foreground">
          {!footerComplete(d) && <Trans>Legal name, postal address and contact are needed.</Trans>}
        </span>
        <Button type="button" variant="outline" onClick={onClose}>
          <Trans>Close</Trans>
        </Button>
        <Button type="submit" disabled={!changed || save.isPending}>
          <Trans>Save</Trans>
        </Button>
      </div>
    </form>
  )
}
