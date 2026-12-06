import { Trans, useLingui } from "@lingui/react/macro"

import { TextField } from "@/features/settings/inputs"
import { SES_NAME } from "@/features/settings/products/emailForm"
import type { EmailProps } from "@/features/settings/products/EmailSection"

export function AddressField({ f, set, error }: EmailProps) {
  return (
    <TextField
      id="email-address"
      type="email"
      label={<Trans>Support address</Trans>}
      hint={
        <Trans>
          *@example.com receives every address of the domain that no other channel has; replies then go out from the
          address the customer wrote to.
        </Trans>
      }
      error={error("address")}
      required
      maxLength={320}
      placeholder="support@example.com"
      value={f.address}
      onChange={(address) => set({ address })}
    />
  )
}

export function SenderFields({ f, set, error }: EmailProps) {
  const { t } = useLingui()
  return (
    <>
      <TextField
        id="email-display-name"
        label={<Trans>Display name</Trans>}
        hint={<Trans>The channel name when empty.</Trans>}
        error={error("display_name")}
        maxLength={200}
        placeholder={t`Acme Support`}
        value={f.displayName}
        onChange={(displayName) => set({ displayName })}
      />
      <TextField
        id="email-from"
        type="email"
        label={<Trans>From address (optional)</Trans>}
        hint={<Trans>When your provider sends from another address. Replies still come to the support address.</Trans>}
        error={error("from_address")}
        maxLength={320}
        placeholder="no-reply@example.com"
        value={f.fromAddress}
        onChange={(fromAddress) => set({ fromAddress })}
      />
    </>
  )
}

export function SesNames({ f, set, error }: EmailProps) {
  const bad = (v: string) => !/^[A-Za-z0-9_-]{0,64}$/.test(v.trim())
  const invalid = <Trans>Use letters, digits, - and _, at most 64.</Trans>
  const input = { maxLength: 64, pattern: SES_NAME, dir: "ltr", autoComplete: "off" }
  return (
    <>
      <TextField
        id="ses-tenant"
        label={<Trans>SES tenant</Trans>}
        error={error("ses.tenant") ?? (bad(f.sesTenant) && invalid)}
        {...input}
        value={f.sesTenant}
        onChange={(sesTenant) => set({ sesTenant })}
      />
      <TextField
        id="ses-configuration-set"
        label={<Trans>Configuration set</Trans>}
        error={error("ses.configuration_set") ?? (bad(f.sesSet) && invalid)}
        {...input}
        value={f.sesSet}
        onChange={(sesSet) => set({ sesSet })}
      />
    </>
  )
}
