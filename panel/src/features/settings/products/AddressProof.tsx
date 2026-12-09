import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { Part } from "@/features/settings/products/Part"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Note } from "@/features/settings/Note"
import { useChannelAction } from "@/features/settings/products/channelQueries"
import { api, unwrap, type Channel } from "@/lib/api"
import { formatDateTime } from "@/lib/format"

const DIGITS = 8

export function AddressProof({ channel }: { channel: Channel }) {
  const { t, i18n } = useLingui()
  const [code, setCode] = useState("")
  const path = { channelId: channel.id }
  const send = useChannelAction(channel, () =>
    unwrap(api.POST("/v1/channels/{channelId}/verification-code", { params: { path } }))
  )
  const verify = useChannelAction(channel, (typed: string) =>
    unwrap(api.POST("/v1/channels/{channelId}/verify", { params: { path }, body: typed ? { code: typed } : {} }))
  )
  const v = channel.email?.verification
  if (!v) return null
  const address = channel.email?.address ?? ""
  const date = (at: string | null | undefined) => (at ? formatDateTime(at, i18n.locale) : "")
  const title = <Trans>Address proof</Trans>
  if (v.state === "verified") {
    const when = date(v.verified_at)
    return (
      <Part
        id="verification"
        title={title}
        text={
          v.method === "dns" ? (
            <Trans>Proven with the DNS record on {when}.</Trans>
          ) : v.method === "operator" ? (
            <Trans>Vouched for by the server's operator on {when}.</Trans>
          ) : (
            <Trans>Proven with a code on {when}.</Trans>
          )
        }
      />
    )
  }
  const taken = v.problem === "taken"
  const codeOpen = !!v.code_sent_at && v.code_allowed
  const expires = date(v.code_expires_at)
  const checked = date(v.checked_at)
  return (
    <Part
      id="verification"
      title={title}
      text={<Trans>Until the address is proven, this channel receives mail only at its forwarding address.</Trans>}
    >
      <Note
        danger={taken}
        title={
          taken ? (
            <Trans>Another workspace proved this address later</Trans>
          ) : (
            <Trans>This address does not receive mail yet</Trans>
          )
        }
      >
        <span>
          {taken ? (
            <Trans>
              Mail to <span dir="ltr">{address}</span> goes to that workspace now. Prove the address again to take it
              back, or talk to whoever manages the domain.
            </Trans>
          ) : (
            <Trans>
              Mail forwarded to the forwarding address arrives. Mail sent to <span dir="ltr">{address}</span> itself is
              not routed here until you prove it.
            </Trans>
          )}
        </span>
      </Note>
      {v.code_allowed ? (
        <form
          className="flex flex-col gap-2 text-sm"
          onSubmit={(e) => {
            e.preventDefault()
            if (code.length === DIGITS) verify.mutate(code)
          }}
        >
          <h3 className="font-medium">
            <Trans>Prove it with a code</Trans>
          </h3>
          <p className="text-muted-foreground">
            {codeOpen ? (
              <Trans>
                The code is valid until {expires}. A mailbox that forwards here may prove the address by itself.
              </Trans>
            ) : (
              <Trans>Yuva mails an 8-digit code to the address. Type it here.</Trans>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            {codeOpen && (
              <>
                <Input
                  value={code}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={DIGITS}
                  dir="ltr"
                  aria-label={t`Code`}
                  className="w-36 tabular-nums"
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                />
                <Button type="submit" disabled={code.length !== DIGITS || verify.isPending}>
                  <Trans>Verify</Trans>
                </Button>
              </>
            )}
            <Button
              type="button"
              variant={codeOpen ? "ghost" : "outline"}
              disabled={send.isPending}
              onClick={() => {
                setCode("")
                verify.reset()
                send.mutate()
              }}
            >
              {codeOpen ? <Trans>Send a new code</Trans> : <Trans>Send a code</Trans>}
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-muted-foreground">
          <Trans>A catch-all, or an address on the forwarding domain, can be proven only with a DNS record.</Trans>
        </p>
      )}
      <div className="flex flex-col gap-2 text-sm">
        <h3 className="font-medium">
          <Trans>Prove it with a DNS record</Trans>
        </h3>
        <p className="text-muted-foreground">
          <Trans>One record proves every channel of this workspace on the domain.</Trans>
        </p>
        <CopyText value={v.txt_name} />
        <CopyText value={v.txt_value} />
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" disabled={verify.isPending} onClick={() => verify.mutate("")}>
            <Trans>Check DNS</Trans>
          </Button>
          {checked && (
            <span className="text-muted-foreground">
              <Trans>Last checked {checked}</Trans>
            </span>
          )}
        </div>
      </div>
      <ErrorAlert error={verify.error ?? send.error ?? (taken ? null : v.problem)} />
    </Part>
  )
}
