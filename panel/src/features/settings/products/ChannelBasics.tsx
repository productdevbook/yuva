import { Trans } from "@lingui/react/macro"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { CardRow, DangerCard, SaveCard } from "@/components/SettingsCard"
import { ConfirmButton } from "@/components/SettingsBlocks"
import { AreaField, TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { parseSettings, usePatchChannel } from "@/features/settings/products/channelQueries"
import { Part } from "@/features/settings/products/Part"
import { api, unwrap, type Channel } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

export function General({ channel }: { channel: Channel }) {
  const patch = usePatchChannel(channel)
  const [name, setName] = useState(channel.name)
  return (
    <SaveCard
      id="name"
      title={<Trans>Name</Trans>}
      text={<Trans>Names the channel in the panel.</Trans>}
      note={<Trans>At most 200 characters.</Trans>}
      changed={name.trim() !== channel.name}
      ready={!!name.trim()}
      saving={patch.isPending}
      error={patch.error}
      onCancel={() => setName(channel.name)}
      onSave={() => patch.mutate({ name: name.trim() }, { onSuccess: (saved) => setName(saved.name) })}
    >
      <TextField
        id="channel-name"
        label={<span className="sr-only">{<Trans>Name</Trans>}</span>}
        required
        maxLength={200}
        className="max-w-sm"
        value={name}
        onChange={setName}
      />
    </SaveCard>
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
    <SaveCard
      title={<Trans>Settings</Trans>}
      text={<Trans>Free-form settings your integration reads, as a JSON object.</Trans>}
      changed={raw !== stored}
      ready={!!settings}
      saving={patch.isPending}
      error={patch.error}
      onCancel={() => setRaw(stored)}
      onSave={() =>
        settings &&
        patch.mutate({ settings }, { onSuccess: (saved) => setRaw(JSON.stringify(saved.settings, null, 2)) })
      }
    >
      <SettingsJson value={raw} onChange={setRaw} />
    </SaveCard>
  )
}

export function ChannelKeys({ channel }: { channel: Channel }) {
  const { workspaceId: ws } = useSession()
  const list = useQuery({
    queryKey: keys.apiKeys(ws),
    queryFn: () => unwrap(api.GET("/v1/api-keys")).then((r) => r.items),
  })
  return (
    <Part
      id="keys"
      title={<Trans>Keys</Trans>}
      text={<Trans>API keys that can reach this product. Create and revoke them on the API keys page.</Trans>}
      actions={
        <LinkButton variant="outline" size="sm" className="max-sm:h-10" to="/settings/api-keys">
          <Trans>API keys</Trans>
        </LinkButton>
      }
      after={
        <Loaded query={list}>
          {(all) => {
            const mine = all.filter(
              (k) => !k.revoked_at && (!k.inbox_ids?.length || k.inbox_ids.includes(channel.inbox_id))
            )
            return mine.length > 0 ? (
              mine.map((k) => (
                <CardRow key={k.id}>
                  <span className="min-w-0 flex-1 truncate font-medium">{k.name}</span>
                  <code className="shrink-0 text-xs text-muted-foreground">{k.prefix}…</code>
                </CardRow>
              ))
            ) : (
              <CardRow className="justify-center text-[13px] text-muted-foreground">
                <Trans>No API keys can reach this product yet.</Trans>
              </CardRow>
            )
          }}
        </Loaded>
      }
    />
  )
}

export function RemoveChannel({ channel }: { channel: Channel }) {
  const qc = useQueryClient()
  const { replace } = useRouter()
  const { workspaceId: ws } = useSession()
  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/v1/channels/{channelId}", { params: { path: { channelId: channel.id } } })),
    onSuccess: () => {
      qc.removeQueries({ queryKey: keys.channel(ws, channel.id) })
      void qc.invalidateQueries({ queryKey: keys.channels(ws, channel.inbox_id) })
      void replace(`/settings/inboxes/${channel.inbox_id}`, { block: false })
    },
  })
  return (
    <DangerCard
      title={<Trans>Remove the channel</Trans>}
      text={<Trans>Yuva stops receiving on this channel; conversations that started on it keep their messages.</Trans>}
      action={
        <ConfirmButton
          title={<Trans>Remove this channel?</Trans>}
          description={<Trans>Conversations that started on it keep their messages.</Trans>}
          confirm={<Trans>Remove</Trans>}
          run={() => remove.mutateAsync()}
        >
          <Trans>Remove channel…</Trans>
        </ConfirmButton>
      }
    >
      <ErrorAlert error={remove.error} />
    </DangerCard>
  )
}
