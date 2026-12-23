import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { useBroadcasts } from "@/features/broadcasts/broadcastQueries"
import { BroadcastState } from "@/features/broadcasts/BroadcastState"
import { broadcastLink } from "@/features/broadcasts/link"
import { usePatchList } from "@/features/broadcasts/lists/queries"
import { whenOf } from "@/features/broadcasts/state"
import { useScoped } from "@/features/broadcasts/useScoped"
import type { MailingList } from "@/lib/api"
import { useErrorText } from "@/lib/errors"
import { formatShort } from "@/lib/format"
import { useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: React.ReactNode
  hint: React.ReactNode
  checked: boolean
  disabled: boolean
  onChange: (on: boolean) => void
}) {
  return (
    <button
      type="button"
      role="switch"
      className="y-setr disabled:opacity-60"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className="y-grow">
        <b>{label}</b>
        <small>{hint}</small>
      </span>
      <span className="y-sw2" />
    </button>
  )
}

export function ListAside({ list }: { list: MailingList }) {
  const { i18n } = useLingui()
  const at = useScoped()
  const { canManage } = useSession()
  const all = useBroadcasts(list.inbox_id).data?.pages.flatMap((p) => p.items) ?? []
  const sentTo = all.filter((b) => b.kind === "once" && b.audience.list_ids.includes(list.id)).slice(0, 5)
  const patch = usePatchList(list)
  const errorText = useErrorText()
  const change = (body: { double_opt_in?: boolean; public?: boolean }) =>
    patch.mutate(body, { onError: (e) => toast(errorText(e)) })
  const locked = !canManage || !!list.archived_at || patch.isPending
  return (
    <>
      <section data-side className="y-sec">
        <h3>
          <Trans>Settings</Trans>
        </h3>
        <Toggle
          label={<Trans>E-mail confirmation</Trans>}
          hint={<Trans>A new subscriber joins after clicking the confirmation link</Trans>}
          checked={list.double_opt_in}
          disabled={locked}
          onChange={(on) => change({ double_opt_in: on })}
        />
        <Toggle
          label={<Trans>Show on the preferences page</Trans>}
          hint={<Trans>Subscribers can join and leave this list themselves</Trans>}
          checked={list.public}
          disabled={locked}
          onChange={(on) => change({ public: on })}
        />
      </section>
      <section data-side className="y-sec">
        <h3>
          <Trans>Sent to this list</Trans>
        </h3>
        {sentTo.map((b) => {
          const when = whenOf(b)
          return (
            <Link key={b.id} to={at(broadcastLink(b.id))} className="y-li border-t-0!">
              <span className="y-grow">
                <span className="y-t block" dir="auto">
                  {b.name}
                </span>
                {when && <span className="y-sub block">{formatShort(when, i18n.locale)}</span>}
              </span>
              <BroadcastState b={b} />
            </Link>
          )
        })}
        {sentTo.length === 0 && (
          <p className="y-q y-s13 px-4 pt-2 pb-4">
            <Trans>No broadcast has gone to this list yet.</Trans>
          </p>
        )}
      </section>
    </>
  )
}
