import { Trans } from "@lingui/react/macro"

import { CopyText } from "@/components/CopyText"
import { PanelDialog } from "@/components/PanelDialog"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import type { StatusMonitorWithToken } from "@/lib/api"

function cronEvery(interval: number) {
  const minutes = Math.max(1, Math.round(interval / 60))
  if (minutes < 60) return `*/${minutes} * * * *`
  const hours = Math.round(minutes / 60)
  return hours < 24 ? `0 */${hours} * * *` : "0 0 * * *"
}

function Snippet({ title, hint, value }: { title: React.ReactNode; hint?: React.ReactNode; value?: string }) {
  return (
    <section className="flex min-w-0 flex-col gap-2 text-sm">
      <h3 className="font-medium">{title}</h3>
      {hint && <p className="text-muted-foreground">{hint}</p>}
      {value && <CopyText value={value} />}
    </section>
  )
}

function Beats({ url, interval }: { url: string; interval: number }) {
  const curl = `curl -fsS -m 10 --retry 3 -o /dev/null ${url}`
  return (
    <>
      <Snippet title={<Trans>Send a beat</Trans>} value={curl} />
      <Snippet
        title={<Trans>Cron</Trans>}
        hint={<Trans>Beats only when the job succeeded.</Trans>}
        value={`${cronEvery(interval)} /path/to/job.sh && ${curl}`}
      />
      <Snippet
        title={<Trans>Report a failed run</Trans>}
        hint={<Trans>Fails the monitor at once, without waiting for the grace.</Trans>}
        value={`curl -fsS -m 10 -o /dev/null "${url}?fail=1"`}
      />
    </>
  )
}

function Pushes({ url }: { url: string }) {
  const post = (body: object) =>
    `curl -fsS -X POST -H "Content-Type: application/json" -d '${JSON.stringify(body)}' ${url}`
  return (
    <>
      <Snippet
        title={<Trans>Push a state</Trans>}
        hint={<Trans>operational recovers; degraded, partial_outage and major_outage fail.</Trans>}
        value={post({ state: "major_outage", message: "Checkout is failing" })}
      />
      <Snippet
        title={<Trans>Alertmanager</Trans>}
        hint={<Trans>Firing alerts fail the monitor, resolved ones recover it.</Trans>}
        value={`receivers:\n  - name: yuva-status\n    webhook_configs:\n      - url: ${url}\n        send_resolved: true`}
      />
      <Snippet
        title="Grafana"
        hint={
          <Trans>
            Add a contact point of type Webhook, paste the address above, keep the method POST and use the contact point
            in a notification policy. Firing alerts fail the monitor, resolved ones recover it.
          </Trans>
        }
      />
    </>
  )
}

export function MonitorToken({ monitor, onClose }: { monitor: StatusMonitorWithToken; onClose: () => void }) {
  const { name, url = "" } = monitor
  return (
    <PanelDialog
      title={<Trans>Address of {name}</Trans>}
      description={
        <Trans>Copy the address now: it is shown only once. Anyone who has it can report for this monitor.</Trans>
      }
      onClose={onClose}
      className="max-h-[90svh] overflow-y-auto"
    >
      <CopyText value={url} />
      {monitor.kind === "heartbeat" ? <Beats url={url} interval={monitor.interval ?? 300} /> : <Pushes url={url} />}
      <DialogFooter>
        <Button onClick={onClose}>
          <Trans>Done</Trans>
        </Button>
      </DialogFooter>
    </PanelDialog>
  )
}
