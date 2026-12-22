import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { StatusNotice } from "@/features/broadcasts/StatusNotice"
import { FactsCard } from "@/components/FactsCard"
import { Card, DangerCard, SaveCard } from "@/components/SettingsCard"
import { CheckLine, Dot, KeyValues, Lead, RadioList } from "@/components/SettingsBlocks"
import { Loaded } from "@/features/settings/Loaded"
import { useWorkspaceSettings } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { NameCard, ReportsCard, useSaveWorkspace } from "@/features/settings/workspace/WorkspaceCards"
import { TypedConfirm } from "@/features/settings/TypedConfirm"
import { api, setWorkspace, unwrap, type WorkspaceBroadcasts } from "@/lib/api"
import { formatDate } from "@/lib/format"
import { meKey, useSession } from "@/lib/session"

function Retention() {
  const { t, i18n } = useLingui()
  const { isOwner, membership } = useSession()
  const saved = membership.workspace.retention_days?.toString() ?? ""
  const [deletes, setDeletes] = useState(saved !== "")
  const [days, setDays] = useState(saved || "365")
  const [touched, setTouched] = useState(false)
  const save = useSaveWorkspace()
  const n = Number(days)
  const wrong = deletes && (!Number.isInteger(n) || n < 1 || n > 36500)
  const num = new Intl.NumberFormat(i18n.locale)
  const heading = {
    title: <Trans>Closed conversations</Trans>,
    text: <Trans>How long closed conversations, attachments and raw e-mails are kept. Only owners change this.</Trans>,
  }
  const kept = saved ? (
    <Trans>Closed conversations are kept for {num.format(Number(saved))} days.</Trans>
  ) : (
    <Trans>Everything is kept.</Trans>
  )
  if (!isOwner)
    return (
      <Card {...heading}>
        <p className="text-[13px]">{kept}</p>
      </Card>
    )
  return (
    <SaveCard
      {...heading}
      note={kept}
      changed={(deletes ? days : "") !== saved}
      ready={!wrong}
      saving={save.isPending}
      error={save.error}
      onSave={() => save.mutate({ retention_days: deletes ? n : null })}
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
    </SaveCard>
  )
}

function Broadcasts({ b }: { b: WorkspaceBroadcasts }) {
  const { t, i18n } = useLingui()
  const { canManage, isOwner } = useSession()
  const save = useSaveWorkspace()
  const [on, setOn] = useState(b.by_keys)
  const [signoff, setSignoff] = useState(b.require_signoff)
  const locked = b.require_signoff && !isOwner
  const num = new Intl.NumberFormat(i18n.locale)
  const state = {
    allowed: <Dot tone="good">{t`Can send`}</Dot>,
    approval_required: <Dot tone="warn">{t`Needs approval`}</Dot>,
    approval_requested: <Dot tone="warn">{t`Waiting for approval`}</Dot>,
    suspended: <Dot tone="late">{t`Suspended`}</Dot>,
  }[b.status]
  const share = b.daily_limit ? Math.min(100, (b.sent_today / b.daily_limit) * 100) : 0
  const heading = {
    title: <Trans>Broadcast sending</Trans>,
    text: <Trans>The server’s operator sets the status and the daily limit; a day starts at UTC midnight.</Trans>,
  }
  const figures = (
    <KeyValues
      rows={[
        [
          t`Status`,
          <span key="s" className="flex flex-wrap items-center gap-2">
            {state}
            {b.status_at && (
              <span className="text-muted-foreground">
                <Trans>since {formatDate(b.status_at, i18n.locale)}</Trans>
              </span>
            )}
          </span>,
        ],
        [
          t`Today`,
          <span key="d" className="flex flex-wrap items-center gap-3 tabular-nums">
            {b.daily_limit === undefined ? (
              <Trans>{num.format(b.sent_today)} recipients, no limit</Trans>
            ) : (
              <Trans>
                {num.format(b.sent_today)} / {num.format(b.daily_limit)} recipients
              </Trans>
            )}
            {b.daily_limit !== undefined && (
              <span aria-hidden className="h-1.5 w-28 overflow-hidden rounded-full bg-muted">
                <span className="block h-full bg-primary" style={{ width: `${share}%` }} />
              </span>
            )}
          </span>,
        ],
      ]}
    />
  )
  if (!canManage)
    return (
      <FactsCard {...heading}>
        <StatusNotice />
        {b.mode !== "off" && figures}
      </FactsCard>
    )
  return (
    <SaveCard
      {...heading}
      note={<Trans>Owners and admins change this setting.</Trans>}
      changed={on !== b.by_keys || signoff !== b.require_signoff}
      saving={save.isPending}
      error={save.error}
      onSave={() =>
        save.mutate({
          broadcasts_by_keys: on,
          ...(signoff !== b.require_signoff && { broadcasts_require_signoff: signoff }),
        })
      }
    >
      <StatusNotice />
      {b.mode !== "off" && (
        <>
          {figures}
          <CheckLine
            id="broadcasts-by-keys"
            title={<Trans>Keys and assistants may send broadcasts</Trans>}
            hint={
              <Trans>
                When on, those with the “Schedule and send broadcasts” permission schedule them; when off, they only
                write drafts and send tests.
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
                  Another owner or admin has to approve a broadcast before it is scheduled. Only an owner can turn this
                  off again.
                </Trans>
              ) : (
                <Trans>
                  Another owner or admin has to approve a broadcast before it is scheduled. It needs at least two owners
                  or admins, and only an owner can turn it off again.
                </Trans>
              )
            }
            checked={signoff}
            disabled={locked}
            onChange={setSignoff}
          />
        </>
      )}
    </SaveCard>
  )
}

function DeleteWorkspace() {
  const qc = useQueryClient()
  const { replace } = useRouter()
  const { isOwner, membership } = useSession()
  const [open, setOpen] = useState(false)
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
    <>
      <DangerCard
        title={<Trans>Delete workspace</Trans>}
        text={
          <Trans>
            Removes {name} with its products, channels, conversations, contacts, files, labels, webhooks and API keys
            for everyone; widgets and addresses stop working at once. Members keep their accounts.
          </Trans>
        }
        note={
          isOwner ? (
            <Trans>This cannot be undone. You type the workspace name to confirm.</Trans>
          ) : (
            <Trans>Only owners can delete the workspace.</Trans>
          )
        }
        action={
          isOwner && (
            <Button variant="destructive" size="sm" onClick={() => setOpen(true)}>
              <Trans>Delete workspace…</Trans>
            </Button>
          )
        }
      />
      {open && (
        <TypedConfirm
          title={<Trans>Delete {name}?</Trans>}
          description={
            <Trans>
              Everything in this workspace is deleted for every member, and its widgets, apps, e-mail addresses and API
              keys stop working immediately.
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
            setOpen(false)
          }}
        />
      )}
    </>
  )
}

export function WorkspacePage() {
  const { i18n } = useLingui()
  const { membership } = useSession()
  const workspace = useWorkspaceSettings()
  const name = membership.workspace.name
  const days = membership.workspace.retention_days
  return (
    <SettingsPage part="workspace" intro={<Trans>{name}’s settings for every member.</Trans>}>
      <Lead>
        {days ? (
          <Trans>
            Closed conversations are kept for <b>{new Intl.NumberFormat(i18n.locale).format(days)} days</b>.
          </Trans>
        ) : (
          <Trans>Closed conversations are kept until someone deletes them.</Trans>
        )}
      </Lead>
      <Loaded query={workspace}>
        {(w) => (
          <>
            <NameCard key={`${w.name}`} w={w} />
            <Retention key={days ?? 0} />
            {w.broadcasts && <Broadcasts key={String(w.broadcasts.by_keys)} b={w.broadcasts} />}
            <ReportsCard key={`${w.timezone}-${w.week_start}`} w={w} />
          </>
        )}
      </Loaded>
      <DeleteWorkspace />
    </SettingsPage>
  )
}
