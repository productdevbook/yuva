import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SheetPage } from "@/components/SheetPage"
import { Button } from "@/components/ui/button"
import { useSubscription } from "@/features/broadcasts/listQueries"
import { ConsentRecord } from "@/features/broadcasts/lists/ConsentRecord"
import { useSubscriptionActions } from "@/features/broadcasts/lists/queries"
import { useComponentsText } from "@/features/broadcasts/lists/SubscriberTable"
import { SubscriptionState } from "@/features/broadcasts/lists/SubscriptionState"
import type { ConsentEvent, Subscription } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useEnumText } from "@/lib/enums"
import { formatDateTime } from "@/lib/format"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

type Shown = Subscription & { events?: ConsentEvent[] }

function Actions({ listId, s, onClose }: { listId: string; s: Shown; onClose: () => void }) {
  const { t } = useLingui()
  const { resend, unsubscribe, remove } = useSubscriptionActions(listId, s.id)
  const [confirm, dialog] = useConfirm()
  const busy = resend.isPending || unsubscribe.isPending || remove.isPending
  const askUnsubscribe = () =>
    confirm({
      title: <Trans>Unsubscribe {s.email}?</Trans>,
      description: (
        <Trans>
          They get no more mail from this list, and it is recorded that the team unsubscribed them. Only they can
          subscribe again, by confirming a mail.
        </Trans>
      ),
      confirm: <Trans>Unsubscribe</Trans>,
      run: () => unsubscribe.mutate(undefined, { onSuccess: () => toast(t`Unsubscribed`) }),
    })
  const askDelete = () =>
    confirm({
      title: <Trans>Delete this subscription?</Trans>,
      description:
        s.state === "unsubscribed" ? (
          <Trans>
            Its consent record is deleted with it. Because they unsubscribed, the address is remembered as opted out, so
            nobody on the team can add it again.
          </Trans>
        ) : (
          <Trans>
            Its consent record is deleted with it, so you can no longer show how they agreed. To stop mailing them,
            unsubscribe them instead.
          </Trans>
        ),
      confirm: <Trans>Delete</Trans>,
      run: () =>
        remove.mutate(undefined, {
          onSuccess: () => {
            toast(t`Subscription deleted`)
            onClose()
          },
        }),
    })
  return (
    <>
      <ErrorAlert error={resend.error ?? unsubscribe.error ?? remove.error} />
      <div className="flex flex-wrap gap-2">
        {s.state === "pending" && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              resend.mutate(undefined, { onSuccess: () => toast(t`The confirmation mail is on its way.`) })
            }
          >
            <Trans>Send the confirmation again</Trans>
          </Button>
        )}
        {s.state !== "unsubscribed" && (
          <Button variant="outline" disabled={busy} onClick={askUnsubscribe}>
            <Trans>Unsubscribe</Trans>
          </Button>
        )}
        <Button variant="destructive" disabled={busy} onClick={askDelete}>
          <Trans>Delete subscription</Trans>
        </Button>
      </div>
      {dialog}
    </>
  )
}

export function SubscriberSheet({
  listId,
  id,
  row,
  names,
  onClose,
}: {
  listId: string
  id: string
  row?: Subscription
  names?: Map<string, string>
  onClose: () => void
}) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const { canManage } = useSession()
  const components = useComponentsText(names)
  const sub = useSubscription(listId, id, canManage)
  const s: Shown | undefined = canManage ? sub.data : row
  const facts: [string, React.ReactNode][] = s
    ? [
        [t`Source`, text.subscriptionSource[s.source]],
        [t`Components`, components(s)],
        [
          t`How they left`,
          s.state === "unsubscribed" && s.unsubscribe_reason && text.unsubscribeReason[s.unsubscribe_reason],
        ],
        ...(s.events
          ? []
          : (
              [
                [t`Added`, s.created_at],
                [t`Agreed`, s.consent_at],
                [t`Confirmed`, s.confirmed_at],
                [t`Unsubscribed`, s.unsubscribed_at],
              ] as [string, string | undefined][]
            ).map(([label, at]): [string, React.ReactNode] => [label, at && formatDateTime(at, i18n.locale)])),
      ]
    : []
  return (
    <SheetPage title={s?.email ?? t`Subscriber`} onClose={onClose}>
      {!s ? (
        canManage && sub.isPending ? (
          <RowSkeletons count={3} />
        ) : (
          <ErrorAlert error={sub.error} />
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <SubscriptionState state={s.state} />
            <Link to={`/contacts/${s.contact.id}`} className="underline underline-offset-4">
              {s.contact.name || <Trans>Open the contact</Trans>}
            </Link>
          </div>
          <Facts rows={facts.filter((f) => f[1])} />
          {s.events && <ConsentRecord events={s.events} agreedAt={s.consent_at} />}
          {canManage && <Actions listId={listId} s={s} onClose={onClose} />}
        </>
      )}
    </SheetPage>
  )
}
