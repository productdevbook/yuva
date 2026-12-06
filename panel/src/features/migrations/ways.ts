import { useLingui } from "@lingui/react/macro"

import { isHelpdesk } from "@/features/migrations/text"
import type { Migration } from "@/lib/api"

export type Way = "forward" | "route" | "mx"

export function isGoogle(m: Migration) {
  return m.preset === "gmail" || m.preset === "google_workspace"
}

export function useWaySteps(m: Migration, provider: string) {
  const { t } = useLingui()
  const address = m.source_address
  const desk = isHelpdesk(m.source)
  const forward = desk
    ? [
        t`Today ${address} is forwarded to ${provider}, in the settings of the mail provider that hosts it or by a rule there.`,
        t`Change that forwarding to the address below, so the mail of ${address} reaches Yuva instead of ${provider}.`,
        t`If your mail provider mails a confirmation to that address, it arrives in this inbox as a conversation; open it there.`,
      ]
    : isGoogle(m)
      ? [
          t`In Gmail, open Settings › See all settings › Forwarding and POP/IMAP.`,
          t`Choose “Add a forwarding address” and paste the address below.`,
          t`Google mails a confirmation code to that address. It shows up on this page: enter it in Gmail, or open its link.`,
          t`Choose “Forward a copy of incoming mail to” the address, keep Gmail's copy in the inbox, and save.`,
        ]
      : [
          t`Open ${provider}'s mail settings and find forwarding, or a filter that forwards all incoming mail.`,
          t`Forward all incoming mail to the address below and keep a copy in the mailbox.`,
          t`If ${provider} mails a confirmation to that address, it arrives in this inbox as a conversation; open it there.`,
        ]
  const route = desk
    ? [
        t`Ask the admin of your mail server to deliver ${address} to the address below instead of to ${provider}.`,
        t`In Microsoft 365 that is mailbox forwarding or a mail flow rule; an admin may first have to allow external forwarding.`,
      ]
    : m.preset === "google_workspace"
      ? [
          t`In the Google Admin console, open Apps › Google Workspace › Gmail › Routing.`,
          t`Add a rule for ${address} that also delivers its mail to the address below, keeping delivery to the mailbox.`,
        ]
      : [
          t`Ask the admin of your mail server to forward ${address} to the address below on the server, keeping delivery to the mailbox.`,
          t`In Microsoft 365 that is mailbox forwarding or a mail flow rule; an admin may first have to allow external forwarding.`,
        ]
  const mx = [
    t`Only for a domain or subdomain used for support alone: its MX records decide where all of its mail goes.`,
    t`A day ahead, lower the TTL of the MX records, so the change spreads quickly.`,
    t`Point the MX records at Yuva as the e-mail guide describes. Sync catches the mail that still reaches the old server meanwhile.`,
  ]
  const caught = t`Mail that still reaches ${provider} meanwhile is read every two minutes, so nothing is lost.`
  const note = {
    forward: desk
      ? caught
      : isGoogle(m)
        ? t`Gmail forwards only new mail that is not spam. If a Workspace admin turned forwarding off, use the admin's routing.`
        : t`${provider} keeps its copy, so the old mailbox stays complete.`,
    route: desk ? caught : t`The old mailbox keeps its copy.`,
    mx: t`The old mailbox stops receiving mail for that domain.`,
  }
  return { forward, route, mx, note }
}
