import { Trans, useLingui } from "@lingui/react/macro"

import { Facts } from "@/components/Facts"
import type { ConsentEvent } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatDateTime } from "@/lib/format"
import { useMemberMap } from "@/lib/workspace"

type Row = [label: string, value: React.ReactNode]

function detailText(detail: ConsentEvent["detail"], key: string) {
  const v = detail[key]
  return typeof v === "string" && v ? v : undefined
}

function useConsentRows() {
  const { t, i18n } = useLingui()
  return (e: ConsentEvent, fallback?: string) => {
    const obtained = detailText(e.detail, "obtained_at") ?? fallback
    const rows: [string, React.ReactNode | undefined][] = [
      [t`Agreed on`, obtained && formatDateTime(obtained, i18n.locale)],
      [t`What they agreed to`, e.consent_text && <q key="words">{e.consent_text}</q>],
      [
        t`Page`,
        e.page_url && (
          <span key="page" dir="ltr">
            {e.page_url}
          </span>
        ),
      ],
      [t`Reference`, detailText(e.detail, "reference")],
      [
        t`IP address`,
        e.ip && (
          <span key="ip" dir="ltr">
            {e.ip}
          </span>
        ),
      ],
      [
        t`Browser`,
        e.user_agent && (
          <span key="browser" dir="ltr">
            {e.user_agent}
          </span>
        ),
      ],
    ]
    return rows.filter((r): r is Row => !!r[1])
  }
}

function EventItem({ e, extra }: { e: ConsentEvent; extra: Row[] }) {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const member = useMemberMap().get(e.member_id ?? "")
  const by = member ? member.name || member.email : e.api_key_id ? t`An API key` : ""
  return (
    <li className="flex flex-col gap-1 text-sm">
      <span className="flex flex-wrap justify-between gap-x-4">
        <span className="font-medium">{text.consentEvent[e.kind]}</span>
        <time dateTime={e.created_at} className="text-muted-foreground tabular-nums">
          {formatDateTime(e.created_at, i18n.locale)}
        </time>
      </span>
      <span className="text-muted-foreground">
        {[text.consentSource[e.source] ?? e.source, by].filter(Boolean).join(" · ")}
      </span>
      {extra.length > 0 && (
        <details>
          <summary className="cursor-pointer text-muted-foreground">
            <Trans>Details</Trans>
          </summary>
          <div className="pt-2">
            <Facts rows={extra} />
          </div>
        </details>
      )}
    </li>
  )
}

export function ConsentRecord({ events, agreedAt }: { events: ConsentEvent[]; agreedAt?: string }) {
  const consentRows = useConsentRows()
  const proof = events.find((e) => consentRows(e).length > 0)
  return (
    <>
      <section className="flex flex-col gap-3">
        <h3 className="font-semibold">
          <Trans>Consent record</Trans>
        </h3>
        {proof ? (
          <Facts rows={consentRows(proof, agreedAt)} />
        ) : (
          <p className="text-sm text-muted-foreground">
            <Trans>No events recorded.</Trans>
          </p>
        )}
      </section>
      {events.length > 0 && (
        <section className="flex flex-col gap-3">
          <h3 className="font-semibold">
            <Trans>What happened</Trans>
          </h3>
          <ol className="flex flex-col gap-4">
            {events.map((e) => (
              <EventItem key={e.id} e={e} extra={e === proof ? [] : consentRows(e)} />
            ))}
          </ol>
        </section>
      )}
    </>
  )
}
