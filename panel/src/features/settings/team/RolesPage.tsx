import { Trans, useLingui } from "@lingui/react/macro"
import { Fragment } from "react"

import { LinkButton } from "@/components/LinkButton"
import { SettingCard } from "@/components/SettingRow"
import { SettingsPage } from "@/features/settings/SettingsPage"
import type { Role } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { useMembers } from "@/lib/workspace"

const ORDER: Role[] = ["agent", "admin", "owner"]

type Line = [label: React.ReactNode, roles: Role[]]

function Matrix({ title, lines }: { title: React.ReactNode; lines: Line[] }) {
  const { t } = useLingui()
  const text = useEnumText()
  return (
    <SettingCard title={title}>
      <div className="y-mtx" style={{ gridTemplateColumns: "minmax(0,1fr) 88px 88px 88px" }}>
        <span className="y-hd">{t`Permission`}</span>
        {ORDER.map((r) => (
          <span key={r} className="y-hd">
            {text.role[r]}
          </span>
        ))}
        {lines.map(([label, roles], i) => (
          <Fragment key={i}>
            <span>{label}</span>
            {ORDER.map((r) => (
              <span key={r} aria-label={`${text.role[r]}: ${roles.includes(r) ? t`Yes` : t`No`}`}>
                <span aria-hidden>{roles.includes(r) ? "✓" : "–"}</span>
              </span>
            ))}
          </Fragment>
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
      page="Roles"
      wide
      intro={<Trans>Yuva has three roles; every member has one. Owners and admins change roles.</Trans>}
      actions={
        <LinkButton to="/team" variant="outline">
          <Trans>Back to the team</Trans>
        </LinkButton>
      }
    >
      <section className="y-cd">
        <div className="y-figs" style={{ "--n": 3 } as React.CSSProperties}>
          {ORDER.map((r) => {
            const who = members?.filter((m) => m.role === r) ?? []
            return (
              <div key={r} className="y-fig">
                <p className="y-lb">{text.role[r]}</p>
                <p className="y-v">{members ? new Intl.NumberFormat(i18n.locale).format(who.length) : "–"}</p>
                <p className="y-cmp y-el">
                  {members && (who.length ? who.map((m) => m.name || m.email).join(", ") : t`Nobody`)}
                </p>
              </div>
            )
          })}
        </div>
      </section>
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
