import { Trans } from "@lingui/react/macro"
import { Trash2Icon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { SendWhen } from "@/features/compose/SendWhen"

function Part({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 border-t pt-4 text-sm first:border-t-0 first:pt-0">
      <h2 className="text-[13px] font-medium text-muted-foreground">{title}</h2>
      {children}
    </section>
  )
}

export function MailSide({
  when,
  onWhen,
  saved,
  busy,
  onDiscard,
}: {
  when: Date | null
  onWhen: (at: Date | null) => void
  saved: boolean
  busy: boolean
  onDiscard: () => void
}) {
  return (
    <aside className="flex min-w-0 flex-col gap-5 max-lg:border-t max-lg:pt-6">
      <Part title={<Trans>Recipients</Trans>}>
        <p className="text-muted-foreground">
          <Trans>
            A new address becomes a new person. Addresses in Cc become participants of the conversation and get the
            replies. To, Cc and Bcc take at most 50 addresses each.
          </Trans>
        </p>
      </Part>
      <Part title={<Trans>Sending</Trans>}>
        <SendWhen at={when} onChange={onWhen} />
      </Part>
      <Part title={<Trans>Draft</Trans>}>
        <p className="text-muted-foreground">
          {saved ? (
            <Trans>Saved; it stays in Drafts until you send it.</Trans>
          ) : (
            <Trans>A draft is saved once it has a recipient, a subject and some text.</Trans>
          )}
        </p>
        <Button variant="ghost" size="sm" className="self-start text-destructive" disabled={busy} onClick={onDiscard}>
          <Trash2Icon data-icon="inline-start" />
          <Trans>Delete the draft</Trans>
        </Button>
      </Part>
    </aside>
  )
}
