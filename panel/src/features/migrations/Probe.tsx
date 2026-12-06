import { Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Note } from "@/features/settings/Note"
import { useMigrationStep } from "@/features/migrations/queries"
import { useNow } from "@/hooks/use-now"
import type { Migration } from "@/lib/api"
import { formatDateTime } from "@/lib/format"

const GRACE = 10 * 60_000

export function Probe({ m, provider }: { m: Migration; provider: string }) {
  const { i18n } = useLingui()
  const probe = useMigrationStep(m.id, "probe")
  const now = useNow(15_000)
  const address = m.source_address
  const sent = m.probe_sent_at ? new Date(m.probe_sent_at).getTime() : 0
  const stuck = !m.verified_at && !!m.probe_synced_at && sent > 0 && now - sent > GRACE
  const sentAt = m.probe_sent_at ? formatDateTime(m.probe_sent_at, i18n.locale) : ""
  const verifiedAt = m.verified_at ? formatDateTime(m.verified_at, i18n.locale) : ""
  return (
    <>
      <div role="status" aria-live="polite" className="text-sm empty:hidden">
        {m.verified_at ? (
          m.verified_route === "direct" ? (
            <Trans>
              Arrived at {address} directly, {verifiedAt}.
            </Trans>
          ) : (
            <Trans>Arrived through forwarding, {verifiedAt}.</Trans>
          )
        ) : stuck ? (
          <Note danger title={<Trans>Mail still reaches {provider} but is not sent to Yuva yet.</Trans>}>
            <ul className="flex list-disc flex-col gap-1 ps-4">
              <li>
                <Trans>Check that the forwarding address is exactly the one above.</Trans>
              </li>
              <li>
                <Trans>Check that forwarding is turned on and, for Gmail, confirmed with the code.</Trans>
              </li>
              <li>
                <Trans>Check that no filter or admin rule blocks forwarding to other domains.</Trans>
              </li>
            </ul>
          </Note>
        ) : (
          sent > 0 && <Trans>Sent {sentAt}. Waiting for it to arrive…</Trans>
        )}
      </div>
      <ErrorAlert error={probe.error} />
      {m.actions.includes("probe") && (
        <Button
          variant={m.verified_at ? "outline" : "default"}
          className="self-start"
          disabled={probe.isPending}
          onClick={() => probe.mutate()}
        >
          {sent ? <Trans>Send another test message</Trans> : <Trans>Send a test message</Trans>}
        </Button>
      )}
    </>
  )
}
