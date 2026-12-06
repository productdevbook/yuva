import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useNavigate } from "react-router"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { RadioCards } from "@/components/RadioCards"
import { SaveForm } from "@/components/SaveForm"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { StatusNotice } from "@/features/broadcasts/StatusNotice"
import { SwitchField, TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useWorkspaceSettings } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { TypedConfirm } from "@/features/settings/TypedConfirm"
import { api, setWorkspace, unwrap, type WorkspaceBroadcasts } from "@/lib/api"
import { keys } from "@/lib/keys"
import { meKey, useSession } from "@/lib/session"
import { toast } from "@/lib/toast"

function useSaveWorkspace() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return useMutation({
    mutationFn: (body: { retention_days?: number | null; broadcasts_by_keys?: boolean }) =>
      unwrap(api.PATCH("/v1/workspace", { body })),
    onSuccess: (w) => {
      qc.setQueryData(keys.workspace(ws), w)
      void qc.invalidateQueries({ queryKey: meKey })
    },
  })
}

function Retention() {
  const { t } = useLingui()
  const { isOwner, membership } = useSession()
  const saved = membership.workspace.retention_days?.toString() ?? ""
  const [deletes, setDeletes] = useState(saved !== "")
  const [days, setDays] = useState(saved || "365")
  const save = useSaveWorkspace()
  const n = Number(days)
  const wrong = deletes && (!Number.isInteger(n) || n < 1 || n > 36500)
  return (
    <SettingsPart
      title={<Trans>Closed conversations</Trans>}
      text={!isOwner && <Trans>Only owners can change this.</Trans>}
    >
      <SaveForm
        changed={(deletes ? days : "") !== saved}
        ready={!wrong}
        saving={save.isPending}
        error={save.error}
        onSave={() => save.mutate({ retention_days: deletes ? n : null }, { onSuccess: () => toast(t`Saved`) })}
      >
        <RadioCards<"keep" | "delete">
          id="retention"
          label={t`Closed conversations`}
          disabled={!isOwner}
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
              hint: <Trans>A daily run deletes what nobody touched for that long.</Trans>,
            },
          ]}
        />
        {deletes && (
          <TextField
            id="retention-days"
            label={<Trans>Delete after (days)</Trans>}
            hint={<Plural value={n} one="# day" other="# days" />}
            error={wrong && <Trans>Enter whole days from 1 to 36,500.</Trans>}
            type="number"
            inputMode="numeric"
            min={1}
            max={36500}
            disabled={!isOwner}
            value={days}
            onChange={setDays}
          />
        )}
      </SaveForm>
    </SettingsPart>
  )
}

function Broadcasts({ b }: { b: WorkspaceBroadcasts }) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const save = useSaveWorkspace()
  const num = new Intl.NumberFormat(i18n.locale)
  const on = save.isPending ? !!save.variables.broadcasts_by_keys : b.by_keys
  return (
    <SettingsPart title={<Trans>Broadcast sending</Trans>}>
      <StatusNotice />
      {b.mode !== "off" && (
        <>
          <Facts
            rows={[
              [t`Sent today`, num.format(b.sent_today)],
              [t`Daily limit`, b.daily_limit === undefined ? t`No limit` : num.format(b.daily_limit)],
            ]}
          />
          {canManage && (
            <SwitchField
              id="broadcasts-by-keys"
              label={<Trans>Keys and assistants may send broadcasts</Trans>}
              hint={
                <Trans>
                  When off, API keys and connected assistants can write drafts and send tests, and a member schedules
                  them. When on, a key or assistant with the “Schedule and send broadcasts” permission can schedule and
                  resume them.
                </Trans>
              }
              checked={on}
              disabled={save.isPending}
              onChange={(v) => save.mutate({ broadcasts_by_keys: v })}
            />
          )}
          <ErrorAlert error={save.error} />
        </>
      )}
    </SettingsPart>
  )
}

function DeleteWorkspace() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { isOwner, membership } = useSession()
  const [open, setOpen] = useState(false)
  const name = membership.workspace.name
  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/v1/workspace", { body: { name } })),
    onSuccess: async () => {
      setWorkspace(null)
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== meKey[0] })
      await qc.invalidateQueries({ queryKey: meKey })
      void navigate("/", { replace: true })
    },
  })
  return (
    <SettingsPart
      title={<Trans>Delete workspace</Trans>}
      text={
        isOwner ? (
          <Trans>
            Removes {name} with its products, channels, conversations, contacts, files, labels, webhooks and API keys
            for everyone. Members keep their accounts.
          </Trans>
        ) : (
          <Trans>Only owners can delete the workspace.</Trans>
        )
      }
    >
      {isOwner && (
        <Button variant="destructive" className="self-start" onClick={() => setOpen(true)}>
          <Trans>Delete workspace…</Trans>
        </Button>
      )}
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
    </SettingsPart>
  )
}

export function WorkspacePage() {
  const { t } = useLingui()
  const { membership } = useSession()
  const workspace = useWorkspaceSettings()
  return (
    <SettingsPage part="workspace">
      <Facts rows={[[t`Name`, membership.workspace.name]]} />
      <Retention key={membership.workspace.retention_days ?? 0} />
      <Loaded query={workspace}>{(w) => w.broadcasts && <Broadcasts b={w.broadcasts} />}</Loaded>
      <DeleteWorkspace />
    </SettingsPage>
  )
}
