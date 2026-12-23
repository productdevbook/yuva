import { Trans, useLingui } from "@lingui/react/macro"
import { SearchIcon } from "lucide-react"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { IconButton } from "@/components/IconButton"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { Detection } from "@/features/migrations/Detection"
import { Frame } from "@/features/migrations/Frame"
import {
  useCreateMigration,
  useDetect,
  usePresets,
  useReplaceDraft,
  useUpdateMigration,
} from "@/features/migrations/queries"
import { isHelpdesk } from "@/features/migrations/text"
import { FieldRow } from "@/features/settings/inputs"
import type { Migration, MigrationDetection, MigrationPreset, MigrationPresetId } from "@/lib/api"

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export type ConnectState = { server?: MigrationDetection["server"] }

function Presets({
  label,
  items,
  value,
  onPick,
}: {
  label: string
  items: MigrationPreset[]
  value: MigrationPresetId | null
  onPick: (id: MigrationPresetId) => void
}) {
  const open = items.filter((p) => p.available)
  const current = open.find((p) => p.id === value)?.id ?? null
  const focusable = current ?? open[0]?.id
  const move = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]
    if (!step || open.length === 0) return
    e.preventDefault()
    const at = open.findIndex((p) => p.id === (e.target as HTMLElement).dataset.preset)
    const next = open[(at + step + open.length) % open.length]
    onPick(next.id)
    e.currentTarget.querySelector<HTMLElement>(`[data-preset="${next.id}"]`)?.focus()
  }
  return (
    <section>
      <h3 className="y-s13 y-q y-b6 mb-2">{label}</h3>
      <div role="radiogroup" aria-label={label} className="y-srcg" onKeyDown={move}>
        {items.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            data-preset={p.id}
            aria-checked={p.id === current}
            disabled={!p.available}
            tabIndex={p.id === focusable ? 0 : -1}
            className="y-opt disabled:cursor-default disabled:opacity-60"
            onClick={() => onPick(p.id)}
          >
            <span className="y-rad" />
            <span className="y-col">
              <span className="y-b5">{p.name}</span>
              {!p.available && (
                <span className="y-s13 y-q">
                  {p.id === "microsoft" ? <Trans>Not offered on this server</Trans> : <Trans>Coming later</Trans>}
                </span>
              )}
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

export function SourceStep({ migration, inboxId }: { migration?: Migration; inboxId?: string }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const presets = usePresets()
  const detect = useDetect()
  const create = useCreateMigration()
  const update = useUpdateMigration(migration?.id ?? "")
  const replace = useReplaceDraft()
  const [address, setAddress] = useState(migration?.source_address ?? "")
  const [preset, setPreset] = useState<MigrationPresetId | null>(migration?.preset ?? null)
  const [found, setFound] = useState<MigrationDetection | null>(null)
  const clean = address.trim()
  const valid = EMAIL.test(clean)
  const list = presets.data ?? []
  const chosen = list.find((p) => p.id === preset)
  const desk = isHelpdesk(chosen?.source)
  const detection = found && found.address === clean && !desk ? found : null
  const pending = create.isPending || update.isPending || replace.isPending

  const find = (pick: boolean) => {
    if (!valid) return
    detect.mutate(clean, {
      onSuccess: (d) => {
        setFound(d)
        if (d.available) setPreset((p) => (pick || !p ? d.preset : p))
      },
    })
  }

  const go = () => {
    if (!valid || !chosen?.available) return
    const state: ConnectState = { server: detection?.preset === chosen.id ? detection.server : undefined }
    const onSuccess = (m: Migration) => void navigate(`/migrations/${m.id}/connect`, { state })
    const source = { source: chosen.source, preset: chosen.id, source_address: clean }
    if (migration && migration.source !== chosen.source)
      replace.mutate(
        {
          draft: migration,
          body: {
            ...source,
            ...(migration.inbox_id ? { inbox_id: migration.inbox_id } : {}),
            ...(migration.channel_id ? { channel_id: migration.channel_id } : {}),
          },
        },
        { onSuccess }
      )
    else if (migration) update.mutate({ preset: chosen.id, source_address: clean }, { onSuccess })
    else create.mutate({ ...source, ...(inboxId ? { inbox_id: inboxId } : {}) }, { onSuccess })
  }

  const group = (label: string, items: MigrationPreset[]) => (
    <Presets label={label} items={items} value={preset} onPick={setPreset} />
  )
  const desks = list.filter((p) => isHelpdesk(p.source))
  const files = list.filter((p) => p.source === "file")
  return (
    <Frame
      step="source"
      m={migration}
      title={<Trans>Where should the history come from?</Trans>}
      text={<Trans>Nothing changes at the source; Yuva only reads.</Trans>}
      foot={
        <Button
          type="submit"
          form="migration-source"
          className="ms-auto"
          disabled={!valid || pending || chosen?.available === false}
        >
          {pending && <Spinner data-icon="inline-start" />}
          <Trans>Continue</Trans>
        </Button>
      }
    >
      <form
        id="migration-source"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (chosen) go()
          else find(true)
        }}
      >
        {presets.isPending ? (
          <RowSkeletons count={3} />
        ) : (
          group(
            t`Mailboxes`,
            list.filter((p) => p.source === "imap")
          )
        )}
        <ErrorAlert error={presets.error} />
        {desks.length > 0 && group(t`Help desks`, desks)}
        {files.length > 0 && group(t({ message: "File", context: "migration source" }), files)}
        <div className="flex flex-col gap-4">
          <FieldRow
            id="migration-address"
            label={desk ? <Trans>Support address</Trans> : <Trans>Mailbox address</Trans>}
            hint={
              desk ? (
                <Trans>
                  The address your customers write to. Conversations go into the inbox whose e-mail channel receives it,
                  unless the Map step sends a brand or mailbox elsewhere.
                </Trans>
              ) : chosen?.source === "file" ? (
                <Trans>The address the exported mail was sent to.</Trans>
              ) : (
                <Trans>The mailbox you answer from today. Yuva can find its provider from it.</Trans>
              )
            }
          >
            <div className="flex gap-2">
              <Input
                id="migration-address"
                type="email"
                required
                autoComplete="email"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                onBlur={() => valid && !desk && !detection && !detect.isPending && find(false)}
                placeholder={t`support@example.com`}
              />
              <IconButton
                type="button"
                label={t`Find the provider`}
                disabled={!valid || detect.isPending}
                onClick={() => find(true)}
              >
                {detect.isPending ? <Spinner /> : <SearchIcon />}
              </IconButton>
            </div>
          </FieldRow>
          {detection && <Detection d={detection} />}
          <ErrorAlert error={detect.error} />
        </div>
        <ErrorAlert error={create.error ?? update.error ?? replace.error} />
      </form>
    </Frame>
  )
}
