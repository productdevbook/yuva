import { Trans, useLingui } from "@lingui/react/macro"
import { UsersIcon } from "lucide-react"
import { useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { CardPreview, SaveCard } from "@/components/SettingsCard"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { ZoneInput } from "@/features/broadcasts/ZoneInput"
import { FieldRow, TextField } from "@/features/settings/inputs"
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

function AvatarField({ name }: { name: string }) {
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
    <FieldRow
      id="profile-photo"
      label={<Trans>Photo</Trans>}
      hint={<Trans>PNG, JPEG or WebP, at most 2 MB; it is cropped to a square. Without one, your initials show.</Trans>}
    >
      <div className="flex flex-wrap items-center gap-3">
        <Photo name={name} url={url} size="lg" />
        <input
          ref={input}
          id="profile-photo"
          type="file"
          accept={IMAGE_TYPES.join(",")}
          className="sr-only"
          onChange={(e) => {
            pick(e.target.files?.[0])
            e.target.value = ""
          }}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="max-sm:h-10"
          disabled={upload.isPending}
          onClick={() => input.current?.click()}
        >
          {upload.isPending ? <Trans>Uploading…</Trans> : <Trans>Upload photo</Trans>}
        </Button>
        {url && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="max-sm:h-10"
            disabled={remove.isPending}
            onClick={() => remove.mutate()}
          >
            <Trans>Remove</Trans>
          </Button>
        )}
      </div>
      {(wrong || upload.error || remove.error) && <ErrorAlert error={wrong ?? upload.error ?? remove.error} />}
    </FieldRow>
  )
}

export function NameCard() {
  const { me } = useSession()
  const [name, setName] = useState(me.person.name)
  const save = useUpdateMe()
  const shown = name.trim() || me.person.email
  return (
    <SaveCard
      title={<Trans>Name and photo</Trans>}
      text={<Trans>Your team sees them; they are the same in all your workspaces. Customers see your name only.</Trans>}
      note={<Trans>Names up to 200 characters. A new photo is saved as soon as you pick it.</Trans>}
      changed={name.trim() !== me.person.name}
      ready={!!name.trim()}
      saving={save.isPending}
      error={save.error}
      onSave={() => save.mutate({ name: name.trim() })}
      onCancel={() => setName(me.person.name)}
      preview={
        <CardPreview icon={<UsersIcon />} label={<Trans>How your team sees you</Trans>}>
          <div className="flex w-fit items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm">
            <Photo name={shown} url={me.person.avatar_url} size="sm" />
            <span className="font-medium">{shown}</span>
          </div>
        </CardPreview>
      }
    >
      <TextField
        id="profile-name"
        label={<Trans>Name</Trans>}
        autoComplete="name"
        maxLength={200}
        value={name}
        onChange={setName}
      />
      <AvatarField name={shown} />
    </SaveCard>
  )
}

export function ZoneCard() {
  const { i18n } = useLingui()
  const { me } = useSession()
  const now = me.person.time_zone
  const start = now || browserZone()
  const [zone, setZone] = useState(start)
  const save = useUpdateMe()
  const [at] = useState(() => new Date())
  const label = zone ? zoneLabel(zone, at, i18n.locale) : ""
  return (
    <SaveCard
      title={<Trans>Time zone</Trans>}
      text={<Trans>Your quiet hours follow this zone.</Trans>}
      note={
        now ? (
          <Trans>Reports count in each report's own time zone, the same for everyone.</Trans>
        ) : (
          <Trans>Not set yet; this browser's zone is suggested ({label}).</Trans>
        )
      }
      changed={zone !== start}
      suggested={!now}
      ready={!!zone}
      saving={save.isPending}
      error={save.error}
      onSave={() => save.mutate({ time_zone: zone })}
      onCancel={() => setZone(start)}
    >
      <FieldRow id="profile-zone" label={<span className="sr-only">{<Trans>Time zone</Trans>}</span>}>
        <div className="max-w-sm">
          <ZoneInput id="profile-zone" value={zone} onChange={setZone} />
        </div>
      </FieldRow>
    </SaveCard>
  )
}
