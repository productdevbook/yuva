import { Trans, useLingui } from "@lingui/react/macro"

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useDetails } from "@/features/mail/SearchOperators"

export function OperatorSheet({ onClose }: { onClose: () => void }) {
  const { t } = useLingui()
  const details = useDetails()
  const rows: { op: string; detail: string; example: string }[] = [
    { op: "from:", detail: details.from, example: "from:ada@example.com from:me" },
    { op: "to: cc:", detail: details.to, example: "to:me cc:@example.com" },
    { op: "subject:", detail: details.subject, example: 'subject:"quarterly invoice"' },
    { op: "has:attachment", detail: t`has an attachment`, example: "has:attachment invoice" },
    { op: "is:starred", detail: t`starred by you`, example: "-is:starred" },
    {
      op: "in:",
      detail: details.in,
      example: "in:archive from:ada",
    },
    {
      op: "after: before:",
      detail: t`a day as YYYY-MM-DD, in your time zone`,
      example: "after:2026-01-01 before:2026-02-01",
    },
  ]
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-vh-90 overflow-y-auto sm:max-w-xl" data-testid="operator-help-sheet">
        <DialogHeader>
          <DialogTitle>
            <Trans>Search operators</Trans>
          </DialogTitle>
          <DialogDescription>
            <Trans>
              Add them to plain words. Put a minus before one to leave out what matches, and quotes around a value with
              spaces. Every operator must hold.
            </Trans>
          </DialogDescription>
        </DialogHeader>
        <dl className="grid gap-3">
          {rows.map((r) => (
            <div key={r.op} className="grid gap-0.5">
              <dt className="font-mono text-small font-medium">{r.op}</dt>
              <dd className="text-body text-muted-foreground">{r.detail}</dd>
              <dd>
                <code className="rounded-md border bg-muted px-1.5 py-0.5 font-mono text-caption break-all">
                  {r.example}
                </code>
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  )
}
