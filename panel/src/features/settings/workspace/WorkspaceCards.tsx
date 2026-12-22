import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { FactsCard } from "@/components/FactsCard"
import { SaveCard } from "@/components/SettingsCard"
import { RadioList } from "@/components/SettingsBlocks"
import { Button } from "@/components/ui/button"
import { ZoneInput } from "@/features/broadcasts/ZoneInput"
import { FieldRow, TextField } from "@/features/settings/inputs"
import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import type { components } from "@/lib/schema.gen"
import { meKey, useSession } from "@/lib/session"
import { addDays, browserZone, localParts, zoneLabel } from "@/lib/zones"

type WorkspaceUpdate = components["schemas"]["WorkspaceUpdate"]
type Workspace = components["schemas"]["Workspace"]
type WeekStart = components["schemas"]["ReportWeekStart"]

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"]
const MAX_BYTES = 2 * 1024 * 1024

function useApply() {
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  return (w: Workspace) => {
    qc.setQueryData(keys.workspace(ws), w)
    void qc.invalidateQueries({ queryKey: meKey })
  }
}

export function useSaveWorkspace() {
  const apply = useApply()
  return useMutation({
    mutationFn: (body: WorkspaceUpdate) => unwrap(api.PATCH("/v1/workspace", { body })),
    onSuccess: apply,
  })
}

function LogoImage({ w }: { w: Workspace }) {
  return (
    <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-[10px] border bg-muted text-sm font-medium">
      {w.logo_url ? <img src={w.logo_url} alt="" className="size-full object-cover" /> : w.name.slice(0, 1)}
    </span>
  )
}

function Logo({ w }: { w: Workspace }) {
  const { t } = useLingui()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const apply = useApply()
  const input = useRef<HTMLInputElement>(null)
  const [wrong, setWrong] = useState<string>()
  const upload = useMutation({
    mutationFn: (file: File) =>
      unwrap(
        api.PUT("/v1/workspace/logo", {
          body: { file: file as unknown as string },
          bodySerializer: () => {
            const form = new FormData()
            form.append("file", file, file.name)
            return form
          },
        })
      ),
    onSuccess: apply,
  })
  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/v1/workspace/logo")),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: keys.workspace(ws) })
      void qc.invalidateQueries({ queryKey: meKey })
    },
  })
  const pick = (file: File | undefined) => {
    if (!file) return
    if (!IMAGE_TYPES.includes(file.type)) return setWrong(t`Pick a PNG, JPEG or WebP image.`)
    if (file.size > MAX_BYTES) return setWrong(t`The image is larger than 2 MB.`)
    setWrong(undefined)
    upload.mutate(file)
  }
  return (
    <FieldRow
      id="workspace-logo"
      label={<Trans>Logo</Trans>}
      hint={
        <Trans>PNG, JPEG or WebP, at most 2 MB; it is cropped to a square. Without one, the first letter shows.</Trans>
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <LogoImage w={w} />
        <input
          ref={input}
          id="workspace-logo"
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
          {upload.isPending ? <Trans>Uploading…</Trans> : <Trans>Upload logo</Trans>}
        </Button>
        {w.logo_url && (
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

export function NameCard({ w }: { w: Workspace }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const [name, setName] = useState(w.name)
  const save = useSaveWorkspace()
  const heading = {
    title: <Trans>Name and logo</Trans>,
    text: <Trans>Members see them in the header menu, invited people in the invite e-mail.</Trans>,
  }
  if (!canManage)
    return (
      <FactsCard
        {...heading}
        rows={[
          [t`Name`, <bdi key="name">{w.name}</bdi>],
          [t`Logo`, <LogoImage key="logo" w={w} />],
        ]}
      />
    )
  return (
    <SaveCard
      {...heading}
      note={
        <Trans>
          Names up to 80 characters; a change shows for every member at once. A new logo is saved as soon as you pick
          it.
        </Trans>
      }
      changed={name.trim() !== w.name}
      ready={!!name.trim()}
      saving={save.isPending}
      error={save.error}
      onCancel={() => setName(w.name)}
      onSave={() => save.mutate({ name: name.trim() })}
    >
      <TextField
        id="workspace-name"
        label={<Trans>Name</Trans>}
        className="max-w-sm"
        maxLength={80}
        value={name}
        onChange={setName}
      />
      <Logo w={w} />
    </SaveCard>
  )
}

function weekOf(start: WeekStart, today: string) {
  const [y, m, d] = today.split("-").map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  const first = { sunday: 0, monday: 1, saturday: 6 }[start]
  const from = addDays(today, -((dow - first + 7) % 7))
  return [from, addDays(from, 6)] as const
}

export function ReportsCard({ w }: { w: Workspace }) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const now = w.timezone ?? ""
  const [zone, setZone] = useState(now || browserZone())
  const [week, setWeek] = useState<WeekStart>(w.week_start)
  const [today] = useState(() => localParts(browserZone(), new Date()).date)
  const save = useSaveWorkspace()
  const day = (n: number) =>
    new Intl.DateTimeFormat(i18n.locale, { weekday: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2023, 0, n)))
  const [from, to] = weekOf(week, today)
  const range = new Intl.DateTimeFormat(i18n.locale, { day: "numeric", month: "long", timeZone: "UTC" }).formatRange(
    new Date(`${from}T00:00:00Z`),
    new Date(`${to}T00:00:00Z`)
  )
  const heading = {
    title: <Trans>Reports</Trans>,
    text: <Trans>Where a day and a week start and end in reports; every member sees the same figures.</Trans>,
  }
  if (!canManage)
    return (
      <FactsCard
        {...heading}
        rows={[
          [t`Time zone`, now ? zoneLabel(now, new Date(`${today}T12:00:00Z`), i18n.locale) : t`Not set`],
          [t`First day of the week`, day({ sunday: 1, monday: 2, saturday: 7 }[w.week_start])],
        ]}
      />
    )
  return (
    <SaveCard
      {...heading}
      note={<Trans>The change also splits past reports by the new day and zone.</Trans>}
      changed={zone !== now || week !== w.week_start}
      ready={!!zone}
      saving={save.isPending}
      error={save.error}
      onCancel={() => {
        setZone(now || browserZone())
        setWeek(w.week_start)
      }}
      onSave={() => save.mutate({ timezone: zone, week_start: week })}
    >
      <FieldRow
        id="workspace-zone"
        label={<Trans>Time zone</Trans>}
        hint={
          now ? (
            <Trans>Members see times in their own zone; reports count in this one for everyone.</Trans>
          ) : (
            <Trans>Not set yet: reports use each member's browser zone. This browser's zone is suggested.</Trans>
          )
        }
      >
        <div className="max-w-sm">
          <ZoneInput id="workspace-zone" value={zone} onChange={setZone} />
        </div>
      </FieldRow>
      <div className="flex flex-col gap-2">
        <span className="text-sm font-medium">
          <Trans>First day of the week</Trans>
        </span>
        <RadioList<WeekStart>
          id="workspace-week"
          label={t`First day of the week`}
          row
          value={week}
          onChange={setWeek}
          options={[
            { value: "monday", title: day(2) },
            { value: "sunday", title: day(1) },
            { value: "saturday", title: day(7) },
          ]}
        />
        <p className="text-[13px] text-muted-foreground">
          <Trans>This week shows in reports as {range}.</Trans>
        </p>
      </div>
    </SaveCard>
  )
}
