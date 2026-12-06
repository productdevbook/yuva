import { Trans, useLingui } from "@lingui/react/macro"
import { ZapIcon } from "lucide-react"

import { BroadcastListPage } from "@/features/broadcasts/BroadcastListPage"
import { useNumber } from "@/features/broadcasts/numbers"
import { sentenceCase, useTriggerSentence } from "@/features/broadcasts/trigger"
import type { Broadcast, BroadcastState } from "@/lib/api"

const STATES: Record<string, BroadcastState[]> = {
  active: ["active", "scheduled"],
  paused: ["paused"],
  drafts: ["draft"],
  stopped: ["cancelled", "failed"],
}

function About({ b }: { b: Broadcast }) {
  const { i18n } = useLingui()
  return sentenceCase(useTriggerSentence(b), i18n.locale)
}

export function TriggeredListPage() {
  const { t } = useLingui()
  const num = useNumber()
  const some = (n = 0) => n > 0 && num(n)
  return (
    <BroadcastListPage
      kind="triggered"
      label={t`Triggered e-mails`}
      create={t`New triggered e-mail`}
      search={t`Search triggered e-mails`}
      empty={{ icon: <ZapIcon />, title: <Trans>No triggered e-mails yet</Trans> }}
      views={[
        ["all", t`All`],
        ["active", t`Active`],
        ["paused", t`Paused`],
        ["drafts", t`Drafts`],
        ["stopped", t`Stopped`],
      ]}
      matches={(view, b) => view === "all" || STATES[view].includes(b.state)}
      about={About}
      figures={[
        { key: "sent", head: t`Sent`, from: "sm", cell: (b) => some(b.counts.sent) },
        { key: "replies", head: t`Replies`, from: "md", cell: (b) => some(b.counts.replied) },
        { key: "waiting", head: t`Waiting`, from: "md", cell: (b) => some(b.counts.waiting) },
      ]}
    />
  )
}
