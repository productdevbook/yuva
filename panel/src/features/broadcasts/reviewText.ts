import { useLingui } from "@lingui/react/macro"

import { isChecking, useDeliverability } from "@/features/broadcasts/deliverability"
import { paceGap } from "@/features/broadcasts/pace"
import { useDesign } from "@/features/designs/designQueries"
import { footerInEnglish, missing, versions } from "@/features/designs/versions"
import type { Broadcast, BroadcastReview, BroadcastReviewItem, BroadcastReviewKey } from "@/lib/api"
import { formatBytes, languageName } from "@/lib/format"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"
import { dayLabel, nextWindowOpening, wallClock } from "@/lib/zones"

function useDeliverabilityText(b: Broadcast, review: BroadcastReview) {
  const { t } = useLingui()
  const item = review.items.find((i) => i.key === "deliverability")
  const wanted = item?.status === "warning"
  const check = useDeliverability(wanted ? b.channel_id : undefined).data
  if (item?.status === "blocking")
    return t`The last check found no passing DKIM signature. Set up DKIM with your SMTP provider, or turn on Yuva DKIM for the channel.`
  if (check === null)
    return t`The channel’s deliverability was never checked. Run the check before the first broadcast.`
  if (!check) return t`The last deliverability check found something to fix.`
  if (isChecking(check)) return t`The deliverability check has not finished yet.`
  if (check.state === "timeout") return t`The last check’s test mail did not come back within 10 minutes. Check again.`
  if (check.state === "failed")
    return t`The last check could not send its test mail. Look at the channel’s SMTP settings.`
  const found: string[] = []
  if (check.state === "unverifiable")
    found.push(t`Only DNS could be checked, not how receiving servers judge the mail.`)
  else if (!check.dkim.aligned) found.push(t`DKIM does not pass for the sending domain.`)
  else if (!check.dkim.covers_list_unsubscribe)
    found.push(t`The DKIM signature does not cover the unsubscribe headers.`)
  if (!check.dmarc.record) found.push(t`The sending domain has no DMARC record.`)
  return found.length ? found.join(" ") : t`The last deliverability check found something to fix.`
}

export function useItemText(b: Broadcast, review: BroadcastReview) {
  const { t, i18n } = useLingui()
  const deliverability = useDeliverabilityText(b, review)
  const doc = useDesign(b.design_id ?? "").data?.document
  const status = useSession().membership.workspace.broadcasts
  const tenantMissing = useInboxes().data?.find((i) => i.id === b.inbox_id)?.ses_tenant?.state === "missing"
  const size = review.html_bytes !== undefined ? formatBytes(review.html_bytes, i18n.locale) : ""
  const days = review.days ?? 0
  const paceDays = Math.ceil((paceGap(b.pace) * Math.max(0, review.recipients - 1)) / 86400)
  const titles: Record<BroadcastReviewKey, string> = {
    sender_identity: t`Sender details for the footer`,
    sender_ready: t`Sending channel`,
    deliverability: t`Deliverability`,
    approval: t`Permission to send`,
    signoff: t`Sign-off`,
    design: t`Design`,
    audience_nonempty: t`Recipients`,
    audience_rules: t`Activity rules`,
    merge_fields: t`Merge fields`,
    html_size: t`Mail size`,
    images_alt: t`Image descriptions`,
    links: t`Links`,
    subject: t`Subject`,
    daily_cap: t`Daily limit`,
    pace: t`Sending pace`,
    send_window: t`Sending hours`,
    test_sent: t`Test mail`,
    click_tracking: t`Click tracking`,
    ses_tenant: t`Amazon SES tenant`,
    translations: t`Languages`,
    message_block: t`Message block`,
    trigger: t`Trigger`,
    basis: t`Why they get this mail`,
  }
  const name = (tag: string) => languageName(tag, i18n.locale)
  const list = (xs: string[]) => new Intl.ListFormat(i18n.locale, { type: "conjunction" }).format(xs)
  const translationText = () => {
    const tags = doc ? versions(doc) : []
    const own = b.translations ?? {}
    const found: string[] = []
    if (tags.length > 1) {
      const base = name(tags[0])
      const noSubject = tags.slice(1).filter((tag) => !own[tag]?.subject)
      const gaps = tags
        .slice(1)
        .map((tag) => [tag, missing(doc!, tag).length] as const)
        .filter(([, n]) => n > 0)
      const english = tags.filter(footerInEnglish)
      if (noSubject.length) {
        const languages = list(noSubject.map(name))
        found.push(t`Without a subject of their own, these get the ${base} subject: ${languages}.`)
      }
      if (gaps.length) {
        const languages = list(gaps.map(([tag, n]) => `${name(tag)} (${n})`))
        found.push(t`Some texts are not translated, so the ${base} text shows: ${languages}.`)
      }
      if (english.length) {
        const languages = list(english.map(name))
        found.push(t`The required footer is in English for: ${languages}.`)
      }
    }
    const unused = Object.keys(own)
      .filter((tag) => !tags.includes(tag))
      .sort()
    if (unused.length) {
      const languages = list(unused.map(name))
      found.push(t`The design has no version for these subjects, so they are not used: ${languages}.`)
    }
    return found.length ? found.join(" ") : t`Some language versions are not complete.`
  }
  const problem = (it: BroadcastReviewItem): string | null => {
    const blocking = it.status === "blocking"
    switch (it.key) {
      case "sender_identity":
        return t`The inbox has no legal name or postal address yet. Every broadcast ends with them, as the law asks.`
      case "sender_ready":
        return t`The channel cannot send yet. It needs an SMTP account and an address to send from.`
      case "deliverability":
        return deliverability
      case "approval":
        return status?.status === "suspended"
          ? t`The workspace may not send broadcasts for now.`
          : status?.status === "approval_requested"
            ? t`The server’s operator has not answered the request yet.`
            : t`The server’s operator has to approve broadcasts for this workspace first.`
      case "signoff":
        return t`Another owner or admin has to approve this broadcast before it goes out. Ask for a sign-off.`
      case "design":
        return t`Pick a design that renders without errors.`
      case "audience_nonempty":
        return t`Nobody would get this mail. Pick lists with subscribers, or loosen the conditions.`
      case "merge_fields":
        return t`A merge field without a fallback would be empty for some recipients. Give it a fallback.`
      case "html_size":
        return blocking
          ? t`The mail is ${size}. Gmail cuts mail off above 102 KB, so make it shorter.`
          : t`The mail is ${size}, close to the 102 KB where Gmail cuts it off.`
      case "images_alt":
        return t`Some images have no description for people who cannot see them.`
      case "links":
        return blocking ? t`Some links are not valid.` : t`Some links use http: instead of https:.`
      case "subject":
        return blocking
          ? t`Write a subject of at most 300 characters.`
          : t`Inboxes cut off subjects longer than 80 characters.`
      case "daily_cap":
        return days > 1 ? t`Under the workspace’s daily limit, sending takes ${days} days.` : null
      case "pace":
        return blocking
          ? t`At this pace, sending would take about ${paceDays} days. A broadcast may take at most 365 days: raise the pace or send to fewer people.`
          : null
      case "send_window": {
        const opening = b.send_window
          ? nextWindowOpening(b.timezone, new Date(), b.send_window.start, b.send_window.end)
          : null
        if (!opening) return null
        const time = wallClock(opening.time, i18n.locale)
        const date = dayLabel(opening.date, i18n.locale)
        return t`The sending hours are closed right now; sending starts at ${time} on ${date}.`
      }
      case "test_sent":
        return t`No test went out since the last change.`
      case "ses_tenant":
        return tenantMissing
          ? t`The inbox’s Amazon SES tenant no longer exists. The server creates it again; until then the broadcast cannot go out.`
          : blocking
            ? t`Amazon SES paused this inbox’s tenant, or the channel lost its tenant isolation. The broadcast cannot go out until the server’s operator fixes it.`
            : t`The inbox’s Amazon SES tenant is still being set up. The broadcast can go out, but check this again before it starts.`
      case "click_tracking":
        return t`Links will point at this server’s link domain instead of your own. Spam filters look at link domains.`
      case "translations":
        return translationText()
      case "trigger":
        return blocking && b.trigger?.event === "subscribed"
          ? t`The list that starts this e-mail was deleted. Choose another list, or stop this triggered e-mail and create a new one.`
          : t`Choose what starts the e-mail and how long after it the mail goes out.`
      case "basis":
        return b.trigger?.basis === "service"
          ? t`Service mail is only about using the product: onboarding, the person’s account, a request for feedback. Advertising, newsletters and offers need the marketing basis.`
          : t`Pick the lists whose subscribers get this mail.`
      case "audience_rules":
        return t`A rule about clicks uses an earlier broadcast that was deleted or finished more than 400 days ago, so nobody knows anymore who clicked in it.`
      case "message_block":
        return t`This design has a message block, which holds the text of a conversation message. A broadcast would show it empty. Pick another design or take the block out.`
    }
  }
  return { titles, problem }
}
