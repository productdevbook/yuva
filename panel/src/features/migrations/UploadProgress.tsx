import { Trans, useLingui } from "@lingui/react/macro"

import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { useNumber } from "@/features/broadcasts/numbers"
import type { Upload } from "@/features/migrations/upload"
import { formatBytes } from "@/lib/format"

export function UploadProgress({ state, file, onStop }: { state: Upload; file: File; onStop: () => void }) {
  const { t, i18n } = useLingui()
  const num = useNumber()
  const name = file.name
  const size = formatBytes(file.size, i18n.locale)
  const sent = formatBytes(state.doneBytes, i18n.locale)
  const percent = file.size > 0 ? Math.floor((state.doneBytes / file.size) * 100) : 0
  const step = Math.floor(percent / 10) * 10
  const doneParts = num(state.done.size)
  const totalParts = num(state.total)
  const checking = state.phase === "checking"
  const completing = state.phase === "completing"
  const retrying = [...state.active.values()].includes("retrying")
  return (
    <section className="flex flex-col gap-3 text-sm" aria-label={t`Upload of ${name}`}>
      <div className="flex items-center gap-3">
        <span className="min-w-0 flex-1 truncate font-medium" dir="auto">
          {name}
        </span>
        {!completing && (
          <Button variant="outline" size="sm" onClick={onStop}>
            <Trans>Stop</Trans>
          </Button>
        )}
      </div>
      <Progress value={checking ? null : percent} aria-label={t`Upload of ${name}`} />
      <p className="flex flex-wrap justify-between gap-x-3 text-muted-foreground tabular-nums">
        <span>
          {checking ? (
            <Trans>Checking what is already on the server…</Trans>
          ) : completing ? (
            <Trans>All parts arrived. Reading the file…</Trans>
          ) : (
            <Trans>
              {percent}% · {sent} of {size}
            </Trans>
          )}
        </span>
        {!checking && (
          <span className={retrying ? "text-warn" : undefined}>
            {retrying && (
              <>
                <Trans>Trying again</Trans>
                {" · "}
              </>
            )}
            <Trans>
              {doneParts} of {totalParts} parts
            </Trans>
          </span>
        )}
      </p>
      <p className="sr-only" role="status" aria-live="polite">
        {completing ? t`All parts arrived. Reading the file…` : checking ? "" : t`Uploaded ${step}%`}
      </p>
      <p className="text-muted-foreground">
        <Trans>
          Keep this page open. If the connection drops, the upload goes on when it is back; after a reload, pick the
          same file and only the missing parts are sent.
        </Trans>
      </p>
    </section>
  )
}
