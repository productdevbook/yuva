import { Trans, useLingui } from "@lingui/react/macro"
import { CheckIcon, MinusIcon } from "lucide-react"

import { SettingCard } from "@/components/SettingRow"
import { SettingsPage } from "@/features/settings/SettingsPage"
import type { Role } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { useMembers } from "@/lib/workspace"

const ORDER: Role[] = ["agent", "admin", "owner"]

type Line = [label: React.ReactNode, roles: Role[]]

function Can({ yes, label }: { yes: boolean; label: string }) {
  return (
    <span className="grid place-items-center" aria-label={label}>
      {yes ? (
        <CheckIcon aria-hidden className="size-4 text-good" />
      ) : (
        <MinusIcon aria-hidden className="size-4 text-ink-quiet" />
      )}
    </span>
  )
}

function Matrix({ title, lines }: { title: React.ReactNode; lines: Line[] }) {
  const { t } = useLingui()
  const text = useEnumText()
  const cols = "minmax(0,1fr) repeat(3,88px)"
  return (
    <SettingCard title={title}>
      <div role="table" aria-label={typeof title === "string" ? title : undefined}>
        <div
          role="row"
          className="grid min-h-9 items-center px-4 text-xs font-semibold text-ink-quiet max-sm:px-2"
          style={{ gridTemplateColumns: cols }}
        >
          <span role="columnheader">{t`Permission`}</span>
          {ORDER.map((r) => (
            <span key={r} role="columnheader" className="text-center">
              {text.role[r]}
            </span>
          ))}
        </div>
        {lines.map(([label, roles], i) => (
          <div
            key={i}
            role="row"
            className="grid min-h-12 items-center border-t px-4 py-2 max-sm:px-2"
            style={{ gridTemplateColumns: cols }}
          >
            <span role="cell">{label}</span>
            {ORDER.map((r) => (
              <span key={r} role="cell">
                <Can yes={roles.includes(r)} label={roles.includes(r) ? t`Yes` : t`No`} />
              </span>
            ))}
          </div>
        ))}
      </div>
    </SettingCard>
  )
}

export function RolesPage() {
  const { t, i18n } = useLingui()
  const text = useEnumText()
  const members = useMembers().data
  const all: Role[] = ["agent", "admin", "owner"]
  const managers: Role[] = ["admin", "owner"]
  const owners: Role[] = ["owner"]
  return (
    <SettingsPage
      part="roles"
      wide
      intro={
        <Trans>
          Every member has one of three roles. Owners and admins change roles; only an owner makes an owner.
        </Trans>
      }
    >
      <div className="grid grid-cols-3 overflow-hidden rounded-xl border bg-card max-sm:grid-cols-1 sm:[&>*+*]:border-s max-sm:[&>*+*]:border-t">
        {ORDER.map((r) => {
          const who = members?.filter((m) => m.role === r) ?? []
          return (
            <div key={r} className="flex min-w-0 flex-col p-4">
              <span className="text-[13px] text-ink-quiet">{text.role[r]}</span>
              <span className="text-2xl leading-8 font-semibold tabular-nums">
                {members ? new Intl.NumberFormat(i18n.locale).format(who.length) : "–"}
              </span>
              <span className="truncate text-[13px] text-ink-quiet">
                {members && (who.length ? who.map((m) => m.name || m.email).join(", ") : t`Nobody`)}
              </span>
            </div>
          )
        })}
      </div>
      <Matrix
        title={t`Inbox`}
        lines={[
          [<Trans key="1">Reply to, assign, snooze and close conversations in the inboxes they see</Trans>, all],
          [<Trans key="2">See every inbox and every contact</Trans>, managers],
          [<Trans key="3">Create and change labels</Trans>, managers],
          [<Trans key="4">Rules, reply times, fields and people tags</Trans>, managers],
        ]}
      />
      <Matrix
        title={t`Campaigns and publications`}
        lines={[
          [<Trans key="1">Read the mailing lists of their inboxes</Trans>, all],
          [<Trans key="2">Manage mailing lists</Trans>, managers],
          [<Trans key="3">Open, update and resolve incidents</Trans>, all],
          [<Trans key="4">Manage status pages, components and monitors</Trans>, managers],
          [<Trans key="5">Manage analytics properties</Trans>, managers],
        ]}
      />
      <Matrix
        title={t`Team and connections`}
        lines={[
          [<Trans key="1">Invite members and manage teams</Trans>, managers],
          [<Trans key="2">API keys, webhooks, issue trackers and Slack</Trans>, managers],
          [<Trans key="3">Imports and exports</Trans>, managers],
        ]}
      />
      <Matrix
        title={t`Workspace`}
        lines={[
          [<Trans key="1">Name, logo and report days</Trans>, managers],
          [<Trans key="2">How long closed conversations are kept</Trans>, owners],
          [<Trans key="3">Single sign-on and the audit log</Trans>, owners],
          [<Trans key="4">Make someone an owner</Trans>, owners],
          [<Trans key="5">Delete workspace</Trans>, owners],
        ]}
      />
    </SettingsPage>
  )
}
