import { Trans } from "@lingui/react/macro"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useNavigate } from "react-router"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { LinkButton } from "@/components/LinkButton"
import { SaveForm } from "@/components/SaveForm"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { AreaField, TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { parseSettings, usePatchChannel } from "@/features/settings/products/channelQueries"
import { api, unwrap, type Channel } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function General({ channel }: { channel: Channel }) {
  const patch = usePatchChannel(channel)
  const [name, setName] = useState(channel.name)
  return (
    <SettingsPart title={<Trans>General</Trans>}>
      <SaveForm
        changed={name.trim() !== channel.name}
        ready={!!name.trim()}
        saving={patch.isPending}
        error={patch.error}
        onSave={() => patch.mutate({ name: name.trim() }, { onSuccess: (saved) => setName(saved.name) })}
      >
        <TextField
          id="channel-name"
          label={<Trans>Name</Trans>}
          required
          maxLength={200}
          value={name}
          onChange={setName}
        />
      </SaveForm>
    </SettingsPart>
  )
}

export function SettingsJson({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <AreaField
      id="channel-settings"
      label={<Trans>Settings (JSON)</Trans>}
      error={!parseSettings(value) && <Trans>This is not a JSON object.</Trans>}
      rows={6}
      spellCheck={false}
      className="font-mono"
      value={value}
      onChange={onChange}
    />
  )
}

export function ApiSettings({ channel }: { channel: Channel }) {
  const patch = usePatchChannel(channel)
  const stored = JSON.stringify(channel.settings, null, 2)
  const [raw, setRaw] = useState(stored)
  const settings = parseSettings(raw)
  return (
    <SettingsPart title={<Trans>Settings</Trans>}>
      <SaveForm
        changed={raw !== stored}
        ready={!!settings}
        saving={patch.isPending}
        error={patch.error}
        onSave={() =>
          settings &&
          patch.mutate({ settings }, { onSuccess: (saved) => setRaw(JSON.stringify(saved.settings, null, 2)) })
        }
      >
        <SettingsJson value={raw} onChange={setRaw} />
      </SaveForm>
    </SettingsPart>
  )
}

export function ChannelKeys({ channel }: { channel: Channel }) {
  const { workspaceId: ws } = useSession()
  const list = useQuery({
    queryKey: keys.apiKeys(ws),
    queryFn: () => unwrap(api.GET("/v1/api-keys")).then((r) => r.items),
  })
  return (
    <SettingsPart
      title={<Trans>Keys</Trans>}
      text={<Trans>Keys that can reach this product. Create and revoke them under API & MCP.</Trans>}
    >
      <Loaded query={list}>
        {(all) => {
          const mine = all.filter(
            (k) => !k.revoked_at && (!k.inbox_ids?.length || k.inbox_ids.includes(channel.inbox_id))
          )
          return mine.length > 0 ? (
            <Facts end rows={mine.map((k) => [k.name, <code key={k.id}>{k.prefix}…</code>])} />
          ) : (
            <p className="text-sm text-muted-foreground">
              <Trans>No API keys can reach this product yet.</Trans>
            </p>
          )
        }}
      </Loaded>
      <LinkButton variant="outline" className="self-start" to="/settings/api-keys">
        <Trans>API keys</Trans>
      </LinkButton>
    </SettingsPart>
  )
}

export function RemoveChannel({ channel }: { channel: Channel }) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { workspaceId: ws } = useSession()
  const [confirm, dialog] = useConfirm()
  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/v1/channels/{channelId}", { params: { path: { channelId: channel.id } } })),
    onSuccess: () => {
      qc.removeQueries({ queryKey: keys.channel(ws, channel.id) })
      void qc.invalidateQueries({ queryKey: keys.channels(ws, channel.inbox_id) })
      void navigate(`/settings/inboxes/${channel.inbox_id}`, { replace: true })
    },
  })
  return (
    <SettingsPart
      title={<Trans>Remove</Trans>}
      text={<Trans>Conversations that started on this channel keep their messages.</Trans>}
    >
      <Button
        variant="destructive"
        className="self-start"
        disabled={remove.isPending}
        onClick={() =>
          confirm({
            title: <Trans>Remove this channel?</Trans>,
            description: <Trans>Conversations that started on it keep their messages.</Trans>,
            confirm: <Trans>Remove</Trans>,
            run: () => remove.mutate(),
          })
        }
      >
        <Trans>Remove channel</Trans>
      </Button>
      <ErrorAlert error={remove.error} />
      {dialog}
    </SettingsPart>
  )
}
