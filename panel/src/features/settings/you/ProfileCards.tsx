import { Trans, useLingui } from "@lingui/react/macro"
import { useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SettingRow } from "@/components/SettingRow"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { ZoneInput } from "@/features/broadcasts/ZoneInput"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { TextField } from "@/features/settings/inputs"
import { useNow } from "@/hooks/use-now"
import { initials } from "@/lib/format"
import { useRemoveAvatar, useSetAvatar, useUpdateMe } from "@/lib/me"
import { useSession } from "@/lib/session"
import { browserZone, zoneLabel } from "@/lib/zones"

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"]
const MAX_BYTES = 2 * 1024 * 1024

export function Photo({ name, url, size }: { name: string; url?: string; size?: "sm" | "lg" }) {
  return (
    <Avatar size={size} aria-hidden>
      {url && <AvatarImage src={url} alt="" />}
      <AvatarFallback>{initials(name)}</AvatarFallback>
    </Avatar>
  )
}

export function PhotoButtons() {
  const { t } = useLingui()
  const { me } = useSession()
  const input = useRef<HTMLInputElement>(null)
  const upload = useSetAvatar()
  const remove = useRemoveAvatar()
  const [wrong, setWrong] = useState<string>()
  const url = me.person.avatar_url
  const pick = (file: File | undefined) => {
    if (!file) return
    if (!IMAGE_TYPES.includes(file.type)) return setWrong(t`Pick a PNG, JPEG or WebP image.`)
    if (file.size > MAX_BYTES) return setWrong(t`The image is larger than 2 MB.`)
    setWrong(undefined)
    upload.mutate(file)
  }
  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex items-center gap-2">
        <input
          ref={input}
          type="file"
          aria-label={t`Photo`}
          accept={IMAGE_TYPES.join(",")}
          className="sr-only"
          onChange={(e) => {
            pick(e.target.files?.[0])
            e.target.value = ""
          }}
        />
        {url && (
          <Button type="button" variant="ghost" size="sm" disabled={remove.isPending} onClick={() => remove.mutate()}>
            <Trans>Remove</Trans>
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={upload.isPending}
          onClick={() => input.current?.click()}
        >
          {upload.isPending ? <Trans>Uploading…</Trans> : <Trans>Change</Trans>}
        </Button>
      </div>
      {(wrong || upload.error || remove.error) && <ErrorAlert error={wrong ?? upload.error ?? remove.error} />}
    </div>
  )
}

export function NameDialog({ onClose }: { onClose: () => void }) {
  const { t } = useLingui()
  const { me } = useSession()
  const [name, setName] = useState(me.person.name)
  const save = useUpdateMe()
  return (
    <LinkForm
      title={t`Your name`}
      submit={<Trans>Save</Trans>}
      busy={save.isPending}
      ready={!!name.trim()}
      error={save.error}
      onSubmit={() =>
        name.trim() === me.person.name ? onClose() : save.mutate({ name: name.trim() }, { onSuccess: onClose })
      }
      onClose={onClose}
    >
      <TextField
        id="profile-name"
        label={<Trans>Name</Trans>}
        hint={<Trans>The same in all your workspaces; customers see it too.</Trans>}
        autoComplete="name"
        autoFocus
        maxLength={200}
        value={name}
        onChange={setName}
      />
    </LinkForm>
  )
}

export function ZoneDialog({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useLingui()
  const { me } = useSession()
  const now = me.person.time_zone
  const start = now || browserZone()
  const [zone, setZone] = useState(start)
  const save = useUpdateMe()
  const [at] = useState(() => new Date())
  const label = zone ? zoneLabel(zone, at, i18n.locale) : ""
  return (
    <LinkForm
      title={t`Time zone`}
      submit={<Trans>Save</Trans>}
      busy={save.isPending}
      ready={!!zone}
      error={save.error}
      onSubmit={() => (zone === now ? onClose() : save.mutate({ time_zone: zone }, { onSuccess: onClose }))}
      onClose={onClose}
    >
      <LinkField
        id="profile-zone"
        label={<Trans>Time zone</Trans>}
        hint={
          now ? (
            <Trans>Your quiet hours follow this zone.</Trans>
          ) : (
            <Trans>Not set yet; this browser's zone is suggested ({label}).</Trans>
          )
        }
      >
        <ZoneInput id="profile-zone" value={zone} onChange={setZone} />
      </LinkField>
    </LinkForm>
  )
}

export function ZoneRow({ action }: { action?: React.ReactNode }) {
  const { t, i18n } = useLingui()
  const { me } = useSession()
  const now = useNow(60_000)
  const zone = me.person.time_zone
  const label = zoneLabel(zone || browserZone(), new Date(now), i18n.locale)
  return (
    <SettingRow
      name={<Trans>Time zone</Trans>}
      value={zone ? label : <span className="text-ink-quiet">{t`Not set`}</span>}
      hint={
        zone ? (
          <Trans>Your quiet hours follow this zone.</Trans>
        ) : (
          <Trans>Not set yet; this browser's zone is suggested ({label}).</Trans>
        )
      }
      action={action}
    />
  )
}
