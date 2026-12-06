import { Trans, useLingui } from "@lingui/react/macro"
import { CircleCheckIcon, TriangleAlertIcon } from "lucide-react"
import { useState } from "react"

import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { SettingsPart } from "@/components/SettingsPart"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { TextField } from "@/features/settings/inputs"
import { Note } from "@/features/settings/Note"
import { useCreateDkim, useDeleteDkim, useSetDkim } from "@/features/settings/products/deliverability"
import { ApiError, type Channel } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"

const SELECTOR = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/

function NewKey({ channel }: { channel: Channel }) {
  const [selector, setSelector] = useState("yuva")
  const create = useCreateDkim(channel)
  const valid = SELECTOR.test(selector)
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (valid) create.mutate(selector)
      }}
    >
      <p className="text-sm text-muted-foreground">
        <Trans>
          Create a key when your SMTP provider cannot sign with your domain or leaves the unsubscribe headers unsigned.
          Only the DNS record is shown; the private key never leaves the server.
        </Trans>
      </p>
      <TextField
        id="dkim-selector"
        label={<Trans>Selector</Trans>}
        error={!valid && <Trans>Lowercase letters, digits and dashes, not at the start or end.</Trans>}
        maxLength={63}
        dir="ltr"
        value={selector}
        onChange={setSelector}
      />
      <ErrorAlert error={create.error} />
      <Button type="submit" className="self-start" disabled={!valid || create.isPending}>
        {create.isPending && <Spinner data-icon="inline-start" />}
        <Trans>Create key</Trans>
      </Button>
    </form>
  )
}

function Key({ channel, dkim }: { channel: Channel; dkim: NonNullable<NonNullable<Channel["email"]>["dkim"]> }) {
  const { t } = useLingui()
  const toggle = useSetDkim(channel)
  const remove = useDeleteDkim(channel)
  const [confirm, dialog] = useConfirm()
  const code = toggle.error instanceof ApiError ? toggle.error.code : ""
  const missing = code === "dkim_dns_missing"
  const relay = !!dkim.unsupported_reason || code === "dkim_relay_unsupported"
  const signing = dkim.enabled && !relay
  return (
    <>
      <div className="flex items-center gap-2 text-sm">
        <span className="font-medium">
          {t`Selector`} <code>{dkim.selector}</code>
        </span>
        <Badge variant="outline">
          {signing ? <CircleCheckIcon className="text-good" /> : <TriangleAlertIcon className="text-warn" />}
          {signing ? <Trans>Signing</Trans> : relay ? <Trans>Not signing</Trans> : <Trans>Not signing yet</Trans>}
        </Badge>
      </div>
      <div className="flex flex-col gap-2 text-sm">
        <p>
          <Trans>Publish this TXT record in your domain’s DNS:</Trans>
        </p>
        <CopyText value={dkim.dns_name} />
        <CopyText value={dkim.dns_value} />
        <p className="text-muted-foreground">
          <Trans>
            If your DNS provider limits a TXT string to 255 characters, split the value into several strings of one
            record.
          </Trans>
        </p>
      </div>
      {missing && (
        <Note danger>
          <Trans>
            DNS does not answer with this key at the name above yet. Publish the record, wait a few minutes (some
            providers take longer) and try again.
          </Trans>
        </Note>
      )}
      {relay && (
        <Note>
          <Trans>
            This channel’s broadcasts go through Amazon SES, which signs your mail with your domain through Easy DKIM.
            Yuva DKIM is for other relays; set up Easy DKIM for your domain in SES instead.
          </Trans>
        </Note>
      )}
      <ErrorAlert error={remove.error ?? (missing || relay ? null : toggle.error)} />
      <div className="flex flex-wrap gap-2">
        {!relay && (
          <Button
            variant={dkim.enabled ? "outline" : "default"}
            disabled={toggle.isPending}
            onClick={() => toggle.mutate(!dkim.enabled)}
          >
            {toggle.isPending && <Spinner data-icon="inline-start" />}
            {dkim.enabled ? <Trans>Stop signing</Trans> : <Trans>Check DNS and start signing</Trans>}
          </Button>
        )}
        <Button
          variant="destructive"
          disabled={remove.isPending}
          onClick={() =>
            confirm({
              title: <Trans>Delete this DKIM key?</Trans>,
              description: (
                <Trans>
                  Yuva stops signing with it at once. Remove the DNS record afterwards; a new key needs a new record.
                </Trans>
              ),
              confirm: <Trans>Delete key</Trans>,
              run: () => remove.mutate(),
            })
          }
        >
          <Trans>Delete key</Trans>
        </Button>
      </div>
      {dialog}
    </>
  )
}

export function Dkim({ channel }: { channel: Channel }) {
  const dkim = channel.email?.dkim
  return (
    <SettingsPart
      title={
        <span id="dkim">
          <Trans>Yuva DKIM</Trans>
        </span>
      }
      text={
        <Trans>
          Yuva signs this channel’s broadcasts, tests, confirmation and welcome mails with its own key, over the
          unsubscribe headers. Your provider’s signature stays next to it; support replies are not changed.
        </Trans>
      }
    >
      {dkim ? <Key key={dkim.selector} channel={channel} dkim={dkim} /> : <NewKey channel={channel} />}
    </SettingsPart>
  )
}
