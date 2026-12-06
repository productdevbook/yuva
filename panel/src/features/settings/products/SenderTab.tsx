import { Trans, useLingui } from "@lingui/react/macro"

import { Facts } from "@/components/Facts"
import { SettingsPart } from "@/components/SettingsPart"
import { AreaField, TextField } from "@/features/settings/inputs"
import { Note } from "@/features/settings/Note"
import type { TabProps } from "@/features/settings/products/ChatTab"
import { senderComplete, type SenderKey } from "@/features/settings/products/draft"
import { SignatureField } from "@/features/settings/SignatureField"
import type { Inbox } from "@/lib/api"
import { formatRelative } from "@/lib/format"
import { useSession } from "@/lib/session"

export function SenderTab({ d, set, locked }: TabProps) {
  const { t } = useLingui()
  const sender = Object.fromEntries(Object.entries(d.sender).map(([k, v]) => [k, v.trim()]))
  const footer = Object.values(sender).filter(Boolean)
  const field = (k: SenderKey) => ({
    id: `sender-${k}`,
    disabled: locked,
    value: d.sender[k],
    onChange: (v: string) => set({ sender: { ...d.sender, [k]: v } }),
  })
  return (
    <>
      <p className="text-sm text-muted-foreground">
        <Trans>
          The law asks every marketing mail to say who sends it and how to reach them (CAN-SPAM, CASL, Türkiye's
          Regulation on Commercial Communication). Yuva puts this in the footer of every broadcast from this inbox, so
          fill it in before the first one.
        </Trans>
      </p>
      {!senderComplete(sender) && <Note title={<Trans>Needed for broadcasts</Trans>} />}
      <TextField
        label={<Trans>Legal name</Trans>}
        hint={<Trans>Your company or your own name</Trans>}
        maxLength={200}
        placeholder={t`Example Ltd.`}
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
        label={<Trans>Registration</Trans>}
        hint={<Trans>Such as a MERSİS number, trade register or VAT id, if you have one</Trans>}
        maxLength={200}
        {...field("registration")}
      />
      <TextField
        label={<Trans>Contact</Trans>}
        hint={<Trans>An e-mail address, phone number or web address</Trans>}
        maxLength={320}
        placeholder="hello@example.com"
        {...field("contact")}
      />
      {footer.length > 0 && (
        <Note title={<Trans>In the footer</Trans>}>
          <span className="whitespace-pre-line">{footer.join("\n")}</span>
        </Note>
      )}
      <p className="text-sm text-muted-foreground">
        <Trans>
          Replies by e-mail from this inbox end with it, unless the member has their own. Chat replies and notes carry
          none.
        </Trans>
      </p>
      <SignatureField
        id="inbox-signature"
        label={<Trans>Default signature</Trans>}
        disabled={locked}
        placeholder={t`Best regards,`}
        value={d.signature}
        onChange={(signature) => set({ signature })}
      />
    </>
  )
}

export function SesTenant({ inbox }: { inbox: Inbox }) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const name = inbox.name
  const ses = inbox.ses_tenant
  return (
    <SettingsPart
      title={<Trans>Amazon SES tenant</Trans>}
      text={<Trans>Sending reputation of this product, kept apart from the others</Trans>}
    >
      {!ses ? (
        <p className="text-sm text-muted-foreground">
          <Trans>
            {name} sends through its own SMTP account, so there is no Amazon SES tenant. Checks for SPF, DKIM and DMARC
            are on its e-mail channel.
          </Trans>
        </p>
      ) : (
        <>
          {ses.sending_status === "disabled" && canManage && (
            <Note danger>
              <Trans>
                Amazon SES paused this inbox’s sending. Its replies and broadcasts through the server’s SES account are
                refused until the operator reinstates it. Other inboxes keep sending.
              </Trans>
              {ses.paused_by === "aws" && (
                <span>
                  <Trans>Amazon SES itself paused it; the operator has to open a case with AWS.</Trans>
                </span>
              )}
            </Note>
          )}
          {ses.state !== "ready" && (
            <Note danger={ses.state !== "pending"}>
              {ses.state === "pending" ? (
                <Trans>Setting up the tenant…</Trans>
              ) : ses.state === "missing" ? (
                <Trans>
                  The tenant is gone from Amazon SES. Broadcasts are blocked until the server sets it up again.
                </Trans>
              ) : (
                <Trans>Amazon SES refused to set up the tenant.</Trans>
              )}
            </Note>
          )}
          <Facts
            rows={[
              [
                t`Sending`,
                {
                  enabled: t({ message: "Sending", context: "SES tenant status" }),
                  reinstated: t`Reinstated`,
                  disabled: t`Paused`,
                }[ses.sending_status],
              ],
              [
                t`Reputation impact`,
                [{ none: t`None`, low: t`Low`, high: t`High` }[ses.reputation_impact], ses.cause]
                  .filter(Boolean)
                  .join(" · "),
              ],
              ...(ses.checked_at
                ? [[t`Last checked`, formatRelative(ses.checked_at, i18n.locale)] as [string, string]]
                : []),
            ]}
          />
        </>
      )}
    </SettingsPart>
  )
}
