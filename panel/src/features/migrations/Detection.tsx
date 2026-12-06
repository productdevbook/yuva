import { Trans, useLingui } from "@lingui/react/macro"

import { Note } from "@/features/settings/Note"
import { usePresetName } from "@/features/migrations/text"
import type { MigrationDetection } from "@/lib/api"

export function Detection({ d }: { d: MigrationDetection }) {
  const { t } = useLingui()
  const name = usePresetName()(d.preset, d.name)
  const host = d.server?.host ?? ""
  const domain = d.domain
  const how = {
    domain: t`Recognised by the address.`,
    mx: t`Found from the domain's mail servers.`,
    autoconfig: t`Found in the domain's mail settings file.`,
    srv: t`Found from the domain's IMAP record.`,
    guess: t`The server ${host} answered.`,
    none: "",
  }[d.found_by]
  if (d.note === "microsoft_later" || (!d.available && !d.note))
    return (
      <Note title={name}>
        <Trans>
          This mailbox connects only with “Sign in with Microsoft”, which this Yuva server does not offer. Ask its
          operator to set it up.
        </Trans>
      </Note>
    )
  if (d.note === "proton")
    return (
      <Note title="Proton Mail">
        <Trans>
          Proton Mail is reachable over IMAP only through Proton Mail Bridge on your own computer, which a server cannot
          reach. Export the mailbox with Proton Mail's export tool, put the folder in a .zip and upload it as an export
          file below.
        </Trans>
      </Note>
    )
  if (d.note === "cloudflare")
    return (
      <Note>
        <Trans>
          Your domain forwards its mail through Cloudflare Email Routing, so there is no mailbox to read here. Enter the
          address of the mailbox where that mail ends up.
        </Trans>
      </Note>
    )
  if (d.found_by === "none")
    return (
      <Note>
        <Trans>
          No mail server was found for {domain}. Pick your provider below, or “Other IMAP server” and enter the server
          on the next step.
        </Trans>
      </Note>
    )
  return <Note title={name}>{host && d.found_by !== "guess" ? `${how} ${host}` : how}</Note>
}
