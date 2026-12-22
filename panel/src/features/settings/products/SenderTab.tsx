import { Trans, useLingui } from "@lingui/react/macro"
import { MailIcon } from "lucide-react"

import { Facts } from "@/components/Facts"
import { LongValue } from "@/components/FactsCard"
import { Card, CardBody, CardFoot, CardHeading, CardPreview } from "@/components/SettingsCard"
import { AreaField, TextField } from "@/features/settings/inputs"
import { Note } from "@/features/settings/Note"
import { senderComplete, type SenderKey } from "@/features/settings/products/draft"
import { ProductCard, type CardDraft } from "@/features/settings/products/ProductCard"
import { SignatureField } from "@/features/settings/SignatureField"
import type { Inbox } from "@/lib/api"
import { formatRelative } from "@/lib/format"
import { useSession } from "@/lib/session"

export function SenderCards({ draft }: { draft: CardDraft }) {
  const { t } = useLingui()
  const { d, setD, inbox } = draft
  const name = inbox.name
  const sender = Object.fromEntries(Object.entries(d.sender).map(([k, v]) => [k, v.trim()]))
  const footer = [sender.legal_name, sender.postal_address, sender.registration, sender.contact].filter(Boolean)
  const field = (k: SenderKey) => ({
    id: `sender-${k}`,
    value: d.sender[k],
    onChange: (v: string) => setD((x) => ({ ...x, sender: { ...x.sender, [k]: v } })),
  })
  return (
    <>
      <ProductCard
        draft={draft}
        keys={["sender"]}
        title={<Trans>Sender identity</Trans>}
        text={
          <Trans>
            The law asks every marketing mail to say who sends it and how to reach them (CAN-SPAM, CASL, Türkiye's
            Regulation on Commercial Communication). Yuva puts this in the footer of every broadcast from {name}.
          </Trans>
        }
        note={
          senderComplete(sender) ? (
            <Trans>Legal name, postal address and contact are needed for broadcasts.</Trans>
          ) : (
            <span className="text-warn">
              <Trans>Broadcasts need a legal name, a postal address and a contact.</Trans>
            </span>
          )
        }
        facts={[
          [t`Legal name`, sender.legal_name || "–"],
          [t`Postal address`, <LongValue key="address">{sender.postal_address}</LongValue>],
          [t`Registration`, sender.registration || "–"],
          [t`Contact`, sender.contact || "–"],
        ]}
        preview={
          footer.length > 0 && (
            <CardPreview icon={<MailIcon />} label={<Trans>How a subscriber sees it at the end of a broadcast</Trans>}>
              <div className="rounded-lg border bg-card px-4 py-3 text-center text-xs leading-relaxed whitespace-pre-line text-muted-foreground">
                {footer.join(" · ")}
              </div>
            </CardPreview>
          )
        }
      >
        <TextField
          label={<Trans>Legal name</Trans>}
          hint={<Trans>Your company or your own name.</Trans>}
          maxLength={200}
          className="max-w-sm"
          placeholder={t`Example Ltd.`}
          {...field("legal_name")}
        />
        <AreaField
          label={<Trans>Postal address</Trans>}
          hint={<Trans>A real address where you receive post.</Trans>}
          rows={2}
          maxLength={500}
          {...field("postal_address")}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label={
              <>
                <Trans>Registration</Trans>
                <span className="ms-1.5 font-normal text-muted-foreground">
                  <Trans>Optional</Trans>
                </span>
              </>
            }
            hint={<Trans>Such as a MERSİS number, trade register or VAT id.</Trans>}
            maxLength={200}
            {...field("registration")}
          />
          <TextField
            label={<Trans>Contact</Trans>}
            hint={<Trans>An e-mail address, phone number or web address.</Trans>}
            maxLength={320}
            placeholder="hello@example.com"
            {...field("contact")}
          />
        </div>
      </ProductCard>
      <ProductCard
        draft={draft}
        keys={["signature"]}
        facts={[[t`Default signature`, <LongValue key="signature">{d.signature}</LongValue>]]}
        title={<Trans>Default signature</Trans>}
        text={
          <Trans>
            E-mail replies from {name} end with it when the member has none of their own. Chat replies and notes carry
            none.
          </Trans>
        }
      >
        <SignatureField
          id="inbox-signature"
          label={<span className="sr-only">{t`Default signature`}</span>}
          placeholder={t`Best regards,`}
          value={d.signature}
          onChange={(signature) => setD((x) => ({ ...x, signature }))}
        />
      </ProductCard>
    </>
  )
}

export function SesTenant({ inbox }: { inbox: Inbox }) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const name = inbox.name
  const ses = inbox.ses_tenant
  return (
    <Card bare>
      <CardBody>
        <CardHeading
          title={<Trans>Amazon SES tenant</Trans>}
          text={<Trans>The sending reputation of this product, kept apart from the others.</Trans>}
        />
        {!ses ? (
          <p className="text-sm text-muted-foreground">
            <Trans>
              {name} sends through its own SMTP account, so there is no Amazon SES tenant. Checks for SPF, DKIM and
              DMARC are on its e-mail channel.
            </Trans>
          </p>
        ) : (
          <>
            {ses.sending_status === "disabled" && canManage && (
              <Note danger>
                <Trans>
                  Amazon SES paused this inbox’s sending. Its replies and broadcasts through the server’s SES account
                  are refused until the operator reinstates it. Other inboxes keep sending.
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
      </CardBody>
      <CardFoot note={<Trans>Read only: the server sets up the tenant and the operator manages it.</Trans>} />
    </Card>
  )
}
