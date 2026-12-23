import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ChangeButton, SettingCard, SettingRow } from "@/components/SettingRow"
import { Pill } from "@/components/Pill"
import { CheckLine, RadioList } from "@/components/SettingsBlocks"
import { Input } from "@/components/ui/input"
import { StatusNotice } from "@/features/broadcasts/StatusNotice"
import { LinkForm } from "@/features/linking/LinkForm"
import { Loaded } from "@/features/settings/Loaded"
import { useWorkspaceSettings } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { TypedConfirm } from "@/features/settings/TypedConfirm"
import {
  LogoButtons,
  LogoImage,
  NameDialog,
  ReportsDialog,
  useSaveWorkspace,
  useWeekday,
} from "@/features/settings/workspace/WorkspaceCards"
import { useNow } from "@/hooks/use-now"
import { api, setWorkspace, unwrap, type WorkspaceBroadcasts } from "@/lib/api"
import { formatDate } from "@/lib/format"
import type { components } from "@/lib/schema.gen"
import { meKey, useSession } from "@/lib/session"
import { zoneLabel } from "@/lib/zones"

type Workspace = components["schemas"]["Workspace"]
type Editing = "name" | "retention" | "reports" | "broadcasts" | "delete" | null

function RetentionDialog({ onClose }: { onClose: () => void }) {
  const { t } = useLingui()
  const { membership } = useSession()
  const saved = membership.workspace.retention_days?.toString() ?? ""
  const [deletes, setDeletes] = useState(saved !== "")
  const [days, setDays] = useState(saved || "365")
  const [touched, setTouched] = useState(false)
  const save = useSaveWorkspace()
  const n = Number(days)
  const wrong = deletes && (!Number.isInteger(n) || n < 1 || n > 36500)
  return (
    <LinkForm
      title={t`Closed conversations`}
      submit={<Trans>Save</Trans>}
      busy={save.isPending}
      ready={!wrong}
      error={save.error}
      onSubmit={() =>
        (deletes ? days : "") === saved
          ? onClose()
          : save.mutate({ retention_days: deletes ? n : null }, { onSuccess: onClose })
      }
      onClose={onClose}
    >
      <RadioList<"keep" | "delete">
        id="retention"
        label={t`Closed conversations`}
        value={deletes ? "delete" : "keep"}
        onChange={(v) => setDeletes(v === "delete")}
        options={[
          {
            value: "keep",
            title: <Trans>Keep everything</Trans>,
            hint: <Trans>Conversations, attachments and raw e-mails stay until someone deletes them.</Trans>,
          },
          {
            value: "delete",
            title: <Trans>Delete after a set time</Trans>,
            hint: <Trans>A daily run deletes them.</Trans>,
          },
        ]}
      />
      {deletes && (
        <div className="flex flex-col gap-1 sm:ps-6">
          <label htmlFor="retention-days" className="flex flex-wrap items-center gap-2 text-sm">
            <Trans>Delete conversations closed and untouched for</Trans>
            <Input
              id="retention-days"
              type="number"
              inputMode="numeric"
              min={1}
              max={36500}
              className="w-24"
              aria-invalid={(touched && wrong) || undefined}
              value={days}
              onBlur={() => setTouched(true)}
              onChange={(e) => setDays(e.target.value)}
            />
            <Plural
              value={n}
              one="day, with their messages and attachments."
              other="days, with their messages and attachments."
            />
          </label>
          <p className={touched && wrong ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
            {touched && wrong ? (
              <Trans>Enter whole days from 1 to 36,500.</Trans>
            ) : (
              <Trans>
                Raw e-mails older than this are deleted too. From 1 to 36,500 days; what is deleted does not come back.
              </Trans>
            )}
          </p>
        </div>
      )}
    </LinkForm>
  )
}

function BroadcastsDialog({ b, onClose }: { b: WorkspaceBroadcasts; onClose: () => void }) {
  const { t } = useLingui()
  const { isOwner } = useSession()
  const save = useSaveWorkspace()
  const [on, setOn] = useState(b.by_keys)
  const [signoff, setSignoff] = useState(b.require_signoff)
  const locked = b.require_signoff && !isOwner
  return (
    <LinkForm
      title={t`Broadcast sending`}
      submit={<Trans>Save</Trans>}
      busy={save.isPending}
      ready
      error={save.error}
      onSubmit={() =>
        on === b.by_keys && signoff === b.require_signoff
          ? onClose()
          : save.mutate(
              {
                broadcasts_by_keys: on,
                ...(signoff !== b.require_signoff && { broadcasts_require_signoff: signoff }),
              },
              { onSuccess: onClose }
            )
      }
      onClose={onClose}
    >
      <CheckLine
        id="broadcasts-by-keys"
        title={<Trans>Keys and assistants may send broadcasts</Trans>}
        hint={
          <Trans>
            When on, those with the “Schedule and send broadcasts” permission schedule them; when off, they only write
            drafts and send tests.
          </Trans>
        }
        checked={on}
        onChange={setOn}
      />
      <CheckLine
        id="broadcasts-require-signoff"
        title={<Trans>Broadcasts need a sign-off</Trans>}
        hint={
          locked ? (
            <Trans>
              Another owner or admin has to approve a broadcast before it is scheduled. Only an owner can turn this off
              again.
            </Trans>
          ) : (
            <Trans>
              Another owner or admin has to approve a broadcast before it is scheduled. It needs at least two owners or
              admins, and only an owner can turn it off again.
            </Trans>
          )
        }
        checked={signoff}
        disabled={locked}
        onChange={setSignoff}
      />
    </LinkForm>
  )
}

function State({ tone, children }: { tone: "good" | "warn" | "bad"; children: React.ReactNode }) {
  return (
    <Pill tone={tone}>
      <span aria-hidden className="y-dt" />
      {children}
    </Pill>
  )
}

function BroadcastRows({ b, onEdit }: { b: WorkspaceBroadcasts; onEdit?: () => void }) {
  const { t, i18n } = useLingui()
  const num = new Intl.NumberFormat(i18n.locale)
  const state = {
    allowed: <State tone="good">{t`Can send`}</State>,
    approval_required: <State tone="warn">{t`Needs approval`}</State>,
    approval_requested: <State tone="warn">{t`Waiting for approval`}</State>,
    suspended: <State tone="bad">{t`Suspended`}</State>,
  }[b.status]
  const today =
    b.daily_limit === undefined ? (
      <Trans>Sent today {num.format(b.sent_today)} · no daily limit</Trans>
    ) : (
      <Trans>
        Sent today {num.format(b.sent_today)} · daily limit {num.format(b.daily_limit)}
      </Trans>
    )
  const keysLine = b.by_keys ? (
    <Trans>Keys and assistants can send broadcasts.</Trans>
  ) : (
    <Trans>Keys and assistants cannot send broadcasts.</Trans>
  )
  return (
    <SettingRow
      name={<Trans>Broadcast sending</Trans>}
      value={
        <span className="y-row y-wrap">
          {b.mode !== "off" && today}
          {b.mode === "off" ? <State tone="bad">{t`Turned off`}</State> : state}
          {b.mode !== "off" && b.status_at && (
            <span className="y-s13 y-q">
              <Trans>since {formatDate(b.status_at, i18n.locale)}</Trans>
            </span>
          )}
        </span>
      }
      hint={
        <>
          {keysLine} {b.require_signoff && <Trans>Each broadcast needs a sign-off.</Trans>}{" "}
          <Trans>The server’s operator sets the status and the daily limit; a day starts at UTC midnight.</Trans>
        </>
      }
      action={
        onEdit &&
        b.mode !== "off" && (
          <ChangeButton onClick={onEdit}>
            <Trans>Change</Trans>
          </ChangeButton>
        )
      }
    />
  )
}

function DeleteDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const { replace } = useRouter()
  const { membership } = useSession()
  const name = membership.workspace.name
  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/v1/workspace", { body: { name } })),
    onSuccess: async () => {
      setWorkspace(null)
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== meKey[0] })
      await qc.invalidateQueries({ queryKey: meKey })
      void replace("/", { block: false })
    },
  })
  return (
    <TypedConfirm
      title={<Trans>Delete {name}?</Trans>}
      description={
        <Trans>
          Everything in this workspace is deleted for every member, and its widgets, apps, e-mail addresses and API keys
          stop working immediately.
        </Trans>
      }
      label={<Trans>Type the workspace name to confirm</Trans>}
      expected={name}
      confirm={<Trans>Delete this workspace</Trans>}
      busy={remove.isPending}
      error={remove.error}
      onConfirm={() => remove.mutate()}
      onClose={() => {
        remove.reset()
        onClose()
      }}
    />
  )
}

export function WorkspaceRows({ w }: { w: Workspace }) {
  const { t, i18n } = useLingui()
  const now = useNow(60_000)
  const { canManage, isOwner, membership } = useSession()
  const [editing, setEditing] = useState<Editing>(null)
  const day = useWeekday()
  const close = () => setEditing(null)
  const days = membership.workspace.retention_days
  const change = (what: Editing) => (
    <ChangeButton onClick={() => setEditing(what)}>
      <Trans>Change</Trans>
    </ChangeButton>
  )
  return (
    <>
      <SettingCard label={t`Workspace`}>
        <SettingRow
          name={<Trans>Name</Trans>}
          value={<bdi>{w.name}</bdi>}
          hint={
            canManage ? (
              <Trans>Members see it in the menu, invited people in the invite e-mail.</Trans>
            ) : (
              <Trans>Owners and admins change this.</Trans>
            )
          }
          action={canManage && change("name")}
        />
        <SettingRow
          name={<Trans>Logo</Trans>}
          value={<LogoImage w={w} />}
          hint={<Trans>PNG, JPEG or WebP, at most 2 MB; it is cropped to a square.</Trans>}
          action={canManage && <LogoButtons w={w} />}
        />
        <SettingRow
          name={<Trans>Closed conversations</Trans>}
          value={
            days ? (
              <Trans>Delete after {new Intl.NumberFormat(i18n.locale).format(days)} days</Trans>
            ) : (
              <Trans>Keep everything</Trans>
            )
          }
          hint={
            days ? (
              <Trans>A daily run deletes what nobody touched in that time, with attachments and raw e-mails.</Trans>
            ) : isOwner ? (
              <Trans>Conversations, attachments and raw e-mails stay until someone deletes them.</Trans>
            ) : (
              <Trans>Only owners change this.</Trans>
            )
          }
          action={isOwner && change("retention")}
        />
        <SettingRow
          name={<Trans>Report days</Trans>}
          value={
            <Trans>
              {w.timezone ? zoneLabel(w.timezone, new Date(now), i18n.locale) : t`Each member's own time zone`} · weeks
              start on {day(w.week_start)}
            </Trans>
          }
          hint={<Trans>Where a day and a week start and end in reports; every member sees the same figures.</Trans>}
          action={canManage && change("reports")}
        />
        {w.broadcasts && (
          <BroadcastRows b={w.broadcasts} onEdit={canManage ? () => setEditing("broadcasts") : undefined} />
        )}
      </SettingCard>
      {w.broadcasts && (w.broadcasts.mode === "off" || w.broadcasts.status !== "allowed") && <StatusNotice />}
      <SettingCard label={t`Danger zone`}>
        <SettingRow
          name={<Trans>Delete workspace</Trans>}
          value={<Trans>{w.name} and everything in it is deleted.</Trans>}
          hint={
            isOwner ? (
              <Trans>Only owners can do this. It cannot be undone.</Trans>
            ) : (
              <Trans>Only owners can delete the workspace.</Trans>
            )
          }
          action={
            isOwner && (
              <ChangeButton onClick={() => setEditing("delete")}>
                <Trans>Delete workspace…</Trans>
              </ChangeButton>
            )
          }
        />
      </SettingCard>
      {editing === "name" && <NameDialog w={w} onClose={close} />}
      {editing === "retention" && <RetentionDialog onClose={close} />}
      {editing === "reports" && <ReportsDialog w={w} onClose={close} />}
      {editing === "broadcasts" && w.broadcasts && <BroadcastsDialog b={w.broadcasts} onClose={close} />}
      {editing === "delete" && <DeleteDialog onClose={close} />}
    </>
  )
}

export function WorkspacePage() {
  const { membership } = useSession()
  const workspace = useWorkspaceSettings()
  const name = membership.workspace.name
  return (
    <SettingsPage part="workspace" wide intro={<Trans>{name}’s settings for every member.</Trans>}>
      <Loaded query={workspace}>{(w) => <WorkspaceRows w={w} />}</Loaded>
    </SettingsPage>
  )
}
