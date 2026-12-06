import { useLingui } from "@lingui/react/macro"

import type { DeliverabilityCheck } from "@/lib/api"

export type Tone = "ok" | "warn" | "bad" | "unknown"

type Line = { key: string; title: string; tone: Tone; text: string; record?: string }

export function useDeliverabilityLines(c: DeliverabilityCheck): Line[] {
  const { t } = useLingui()
  const read = c.state === "received"
  const from = c.domain
  const lines: Line[] = []
  const running = c.state === "queued" || c.state === "sent"
  const dnsRead = Boolean(c.mx) && !running
  const readingDns = t`Reading DNS records…`

  const spf = c.spf
  const spfDomain = spf.domain ?? from
  const spfLine = (): Pick<Line, "tone" | "text"> => {
    if (read && spf.status === "pass") {
      return spf.aligned
        ? { tone: "ok", text: t`SPF passes for ${spfDomain}.` }
        : {
            tone: "warn",
            text: t`SPF passes for ${spfDomain}, not for the sending domain ${from}, so DMARC relies on DKIM alone. Many providers let you set a custom return-path on your domain.`,
          }
    }
    if (read && (spf.status === "fail" || spf.status === "softfail" || spf.status === "permerror")) {
      return {
        tone: "bad",
        text: t`SPF fails for ${spfDomain}. Add your SMTP provider to its SPF record, and keep it to one valid record.`,
      }
    }
    if (!dnsRead) return { tone: "unknown", text: readingDns }
    if (!spf.record)
      return { tone: "warn", text: t`${from} has no SPF record. Publish one that includes your SMTP provider.` }
    return read
      ? {
          tone: "warn",
          text: t`The receiving server did not confirm SPF. Check that the record includes your SMTP provider.`,
        }
      : { tone: "unknown", text: t`${from} has an SPF record. Whether it passes is known once the test mail is read.` }
  }
  lines.push({ key: "spf", title: "SPF", record: spf.record, ...spfLine() })

  const dkim = c.dkim
  const dkimDomain = dkim.domain ?? ""
  if (!read) {
    lines.push({
      key: "dkim",
      title: "DKIM",
      tone: "unknown",
      text: t`Known only from the receiving server’s results of the test mail.`,
    })
  } else if (dkim.status !== "pass") {
    lines.push({
      key: "dkim",
      title: "DKIM",
      tone: "bad",
      text: t`No DKIM signature passed, so broadcasts cannot be sent. Set up DKIM with your SMTP provider, or turn on Yuva DKIM below.`,
    })
  } else if (!dkim.aligned) {
    lines.push({
      key: "dkim",
      title: "DKIM",
      tone: "warn",
      text: t`DKIM passes for ${dkimDomain}, not for the sending domain ${from}. Set up DKIM for ${from} with your provider, or turn on Yuva DKIM below.`,
    })
  } else if (!dkim.covers_list_unsubscribe) {
    lines.push({
      key: "dkim",
      title: "DKIM",
      tone: "warn",
      text: t`DKIM passes for ${dkimDomain}, but the signature does not cover the unsubscribe headers, which Gmail and Yahoo ask for. Turn on Yuva DKIM below, or ask your provider.`,
    })
  } else {
    lines.push({
      key: "dkim",
      title: "DKIM",
      tone: "ok",
      text: t`DKIM passes for ${dkimDomain} and signs the unsubscribe headers.`,
    })
  }

  const dmarc = c.dmarc
  if (!dnsRead) {
    lines.push({ key: "dmarc", title: "DMARC", tone: "unknown", text: readingDns })
  } else if (!dmarc.record) {
    lines.push({
      key: "dmarc",
      title: "DMARC",
      tone: "warn",
      text: t`${from} has no DMARC record. Publish one at _dmarc.${from}, at least v=DMARC1; p=none.`,
    })
  } else if (read && dmarc.status === "fail") {
    lines.push({
      key: "dmarc",
      title: "DMARC",
      tone: "bad",
      text: t`DMARC fails: neither SPF nor DKIM passes for ${from}. Fix the lines above.`,
      record: dmarc.record,
    })
  } else if (dmarc.policy === "none" || !dmarc.policy) {
    lines.push({
      key: "dmarc",
      title: "DMARC",
      tone: "warn",
      text: t`The policy is none: receivers only report. Move to quarantine once all your mail passes.`,
      record: dmarc.record,
    })
  } else {
    lines.push({
      key: "dmarc",
      title: "DMARC",
      tone: "ok",
      text:
        dmarc.policy === "reject"
          ? t`The policy is reject: mail that fails is refused.`
          : t`The policy is quarantine: mail that fails goes to spam.`,
      record: dmarc.record,
    })
  }

  if (c.mx && !running) {
    const mxDomain = c.mx.domain
    const hosts = c.mx.hosts.join(", ")
    lines.push(
      c.mx.hosts.length
        ? { key: "mx", title: "MX", tone: "ok", text: t`Replies to ${mxDomain} are received by ${hosts}.` }
        : {
            key: "mx",
            title: "MX",
            tone: "bad",
            text: t`${mxDomain} has no MX record, so replies to broadcasts cannot arrive. Publish the MX records of your mail service.`,
          }
    )
  }

  const yd = c.yuva_dkim
  if (yd) {
    const name = yd.dns_name
    lines.push(
      yd.published
        ? { key: "yuva_dkim", title: t`Yuva DKIM`, tone: "ok", text: t`The record at ${name} is published.` }
        : {
            key: "yuva_dkim",
            title: t`Yuva DKIM`,
            tone: "warn",
            text: t`DNS does not answer with the key at ${name} yet. Publish the record below, then check again.`,
          }
    )
  }
  return lines
}
