import { Trans, useLingui } from "@lingui/react/macro"
import { SearchIcon } from "lucide-react"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { IconButton } from "@/components/IconButton"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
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
  return (
    <ToggleGroup
      variant="outline"
      aria-label={label}
      className="flex-wrap"
      value={value ? [value] : []}
      onValueChange={([next]: string[]) => next && onPick(next as MigrationPresetId)}
    >
      {items.map((p) => (
        <ToggleGroupItem key={p.id} value={p.id} disabled={!p.available}>
          {p.name}
          {!p.available && (
            <span className="text-muted-foreground">
              {p.id === "microsoft" ? <Trans>Not offered on this server</Trans> : <Trans>Coming later</Trans>}
            </span>
          )}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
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
      title={<Trans>Where is your mail now?</Trans>}
      text={
        <Trans>
          Enter the address of the mailbox you answer from today. Yuva finds its provider; nothing is read until you
          connect it.
        </Trans>
      }
    >
      <form
        className="flex flex-col gap-8"
        onSubmit={(e) => {
          e.preventDefault()
          if (chosen) go()
          else find(true)
        }}
      >
        <div className="flex flex-col gap-4">
          <FieldRow
            id="migration-address"
            label={desk ? <Trans>Support address</Trans> : <Trans>Mailbox address</Trans>}
            hint={
              desk && (
                <Trans>
                  The address your customers write to. Conversations go into the inbox whose e-mail channel receives it,
                  unless the Map step sends a brand or mailbox elsewhere.
                </Trans>
              )
            }
          >
            <div className="flex gap-2">
              <Input
                id="migration-address"
                type="email"
                autoFocus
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
        <SettingsPart
          title={detection ? <Trans>Not right? Pick your provider</Trans> : <Trans>Or pick your provider</Trans>}
        >
          {presets.isPending ? (
            <RowSkeletons count={2} />
          ) : (
            group(
              t`Mailbox`,
              list.filter((p) => p.source === "imap")
            )
          )}
          <ErrorAlert error={presets.error} />
        </SettingsPart>
        {desks.length > 0 && (
          <SettingsPart
            title={<Trans>Or move from a help desk</Trans>}
            text={
              <Trans>
                Tickets come over with their replies, notes, tags, status and assignee. Enter your support address
                above.
              </Trans>
            }
          >
            {group(t`Help desk`, desks)}
          </SettingsPart>
        )}
        {files.length > 0 && (
          <SettingsPart
            title={<Trans>Or upload an export file</Trans>}
            text={
              <Trans>
                For a very large mailbox, or one Yuva cannot sign in to: Google Takeout, mbox, or .eml or Maildir in a
                zip. Enter the address its mail was sent to above.
              </Trans>
            }
          >
            {group(t`Export file`, files)}
          </SettingsPart>
        )}
        <ErrorAlert error={create.error ?? update.error ?? replace.error} />
        <Button type="submit" className="self-start" disabled={!valid || pending || chosen?.available === false}>
          {pending && <Spinner data-icon="inline-start" />}
          <Trans>Continue</Trans>
        </Button>
      </form>
    </Frame>
  )
}
