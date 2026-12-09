import { Trans, useLingui } from "@lingui/react/macro"
import { EyeIcon } from "lucide-react"
import { useState } from "react"

import { PanelDialog } from "@/components/PanelDialog"
import { Button } from "@/components/ui/button"
import { Preview } from "@/features/designs/designer/Preview"
import { useDesign, useDesignVersion, useRender } from "@/features/designs/designQueries"
import type { Broadcast, BroadcastReport } from "@/lib/api"

const SAFE_ID = /^[\w-]+$/

function marked(html: string, counts: Map<string, number>, label: (n: number) => string) {
  const rules = [...counts]
    .filter(([id]) => SAFE_ID.test(id))
    .map(
      ([id, n]) =>
        `tr[data-yuva-block="${id}"]>td:first-child{position:relative;box-shadow:inset 0 0 0 2px #2563eb}` +
        `tr[data-yuva-block="${id}"]>td:first-child::after{content:"${label(n)}";position:absolute;top:4px;right:4px;background:#2563eb;color:#fff;font:600 12px/1 system-ui,sans-serif;padding:4px 6px;border-radius:999px}`
    )
    .join("")
  const style = `<style>${rules}</style>`
  return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${style}</head>`) : style + html
}

function Overlay({ b, report, onClose }: { b: Broadcast; report: BroadcastReport; onClose: () => void }) {
  const { t } = useLingui()
  const sent = useDesignVersion(b.design_id ?? "", b.design_version)
  const fallback = !sent.data && (b.design_version === undefined || !!sent.error)
  const current = useDesign(fallback ? (b.design_id ?? "") : "").data?.document
  const doc = sent.data?.document ?? current
  const render = useRender(
    doc ? { document: doc, inbox_id: b.inbox_id, locale: report.locale, annotate_blocks: true } : null
  )
  const counts = new Map<string, number>()
  for (const l of report.links ?? []) if (l.block_id) counts.set(l.block_id, (counts.get(l.block_id) ?? 0) + l.clicks)
  const html = render.data?.html ? marked(render.data.html, counts, (n) => t`${n} people`) : undefined
  return (
    <PanelDialog
      title={<Trans>Clicks on the design</Trans>}
      description={
        <Trans>
          The design as it was sent, with the people who opened a link in each block. Blocks without a number had no
          clicks.
        </Trans>
      }
      className="sm:max-w-3xl"
      onClose={onClose}
    >
      {fallback && (
        <p className="text-xs text-muted-foreground">
          <Trans>The sent version is not available, so this is the design as it is saved now.</Trans>
        </p>
      )}
      <div className="max-h-[70svh] overflow-y-auto rounded-xl border">
        <Preview
          html={html}
          width={doc?.theme.width ?? 600}
          phone={false}
          dark={false}
          error={render.error}
          stale={render.isPlaceholderData}
        />
      </div>
    </PanelDialog>
  )
}

export function LinkOverlayButton({ b, report }: { b: Broadcast; report: BroadcastReport }) {
  const [open, setOpen] = useState(false)
  if (!b.design_id || !(report.links ?? []).some((l) => l.block_id)) return null
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <EyeIcon data-icon="inline-start" />
        <Trans>See on the design</Trans>
      </Button>
      {open && <Overlay b={b} report={report} onClose={() => setOpen(false)} />}
    </>
  )
}
