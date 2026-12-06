import { useLingui } from "@lingui/react/macro"

import type { HelpImport } from "@/lib/api"

export const SOURCE_NAMES: Record<HelpImport["source"], string> = {
  zendesk: "Zendesk Guide",
  helpscout: "Help Scout Docs",
}

export const running = (i: HelpImport) => i.state === "queued" || i.state === "running"

export function useImportText() {
  const { t } = useLingui()
  const state: Record<HelpImport["state"], string> = {
    queued: t`Waiting to start`,
    running: t`Running`,
    done: t`Done`,
    failed: t`Failed`,
    cancelled: t`Cancelled`,
  }
  const phase: Record<HelpImport["phase"], string> = {
    source: t`Checking the sign-in`,
    collections: t`Writing collections`,
    articles: t`Writing articles and images`,
    links: t`Rewriting links between articles`,
  }
  return { state, phase }
}
