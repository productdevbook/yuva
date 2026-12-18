import { Trans, useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { DataTable, type Column } from "@/components/DataTable"
import { ErrorAlert } from "@/components/ErrorAlert"
import { IconButton } from "@/components/IconButton"
import { useEnrollments, useRemoveEnrollment } from "@/features/broadcasts/broadcastQueries"
import { Part } from "@/features/broadcasts/ReportParts"
import { MoreButton } from "@/features/inbox/MoreButton"
import type { Broadcast } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatRelative } from "@/lib/format"
import { useSession } from "@/lib/session"
import { zonedDateTime, zoneLabel } from "@/lib/zones"

export function Waiting({ b }: { b: Broadcast }) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const waiting = useEnrollments(b.id, "waiting")
  const remove = useRemoveEnrollment(b.id)
  const [confirm, dialog] = useConfirm()
  const rows = waiting.data?.pages.flatMap((p) => p.items) ?? []
  type Row = (typeof rows)[number]
  const live = b.state === "active" || b.state === "paused"
  const nameOf = (e: Row) => e.contact.name || e.contact.email || t`Unnamed contact`
  const columns: Column<Row>[] = [
    {
      key: "person",
      head: t`Person`,
      text: true,
      cell: (e) => (
        <Link to={`/contacts/${e.contact.id}`} className="font-medium underline-offset-4 hover:underline">
          {nameOf(e)}
        </Link>
      ),
    },
    { key: "since", head: t`Signed in`, from: "sm", cell: (e) => formatRelative(e.triggered_at, i18n.locale) },
    {
      key: "due",
      head: t`Sends`,
      cell: (e) =>
        e.sends_at &&
        `${zonedDateTime(e.sends_at, b.timezone, i18n.locale)} ${zoneLabel(b.timezone, new Date(e.sends_at), i18n.locale)}`,
    },
    ...(canManage && live
      ? [
          {
            key: "remove",
            head: <span className="sr-only">{t`Remove`}</span>,
            cell: (e: Row) => {
              const name = nameOf(e)
              return (
                <IconButton
                  label={t`Take ${name} off the waiting list`}
                  disabled={remove.isPending}
                  onClick={() =>
                    confirm({
                      title: <Trans>Take {name} off the waiting list?</Trans>,
                      description: (
                        <Trans>They get no mail from this triggered e-mail, and it never counts them again.</Trans>
                      ),
                      confirm: <Trans>Remove</Trans>,
                      run: () => remove.mutate(e.contact.id),
                    })
                  }
                >
                  <XIcon />
                </IconButton>
              )
            },
          },
        ]
      : []),
  ]
  return (
    <>
      <ErrorAlert error={remove.error ?? waiting.error} />
      <Part
        title={<Trans>Waiting</Trans>}
        text={
          <Trans>
            When their time comes, the conditions are checked again and whoever no longer matches is skipped. Someone
            you remove never gets this e-mail.
          </Trans>
        }
      >
        <DataTable
          label={t`Waiting`}
          columns={columns}
          rows={rows}
          rowKey={(e) => e.contact.id}
          loading={waiting.isPending}
          empty={<Trans>Nobody is waiting.</Trans>}
        />
      </Part>
      <MoreButton query={waiting} />
      {dialog}
    </>
  )
}
