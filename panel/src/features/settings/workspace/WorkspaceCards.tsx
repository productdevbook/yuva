import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { RadioList } from "@/components/SettingsBlocks"
import { Button } from "@/components/ui/button"
import { ZoneInput } from "@/features/broadcasts/ZoneInput"
import { LinkField, LinkForm } from "@/features/linking/LinkForm"
import { TextField } from "@/features/settings/inputs"
import { api, unwrap } from "@/lib/api"
import { keys } from "@/lib/keys"
import type { components } from "@/lib/schema.gen"
import { meKey, useSession } from "@/lib/session"
import { addDays, browserZone, localParts } from "@/lib/zones"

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

export function LogoImage({ w }: { w: Workspace }) {
  return (
    <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg border bg-muted text-sm font-medium">
      {w.logo_url ? <img src={w.logo_url} alt="" className="size-full object-cover" /> : w.name.slice(0, 1)}
    </span>
  )
}

export function LogoButtons({ w }: { w: Workspace }) {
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
    <div className="flex flex-col items-end gap-2">
      <div className="flex items-center gap-2">
        <input
          ref={input}
          type="file"
          aria-label={t`Logo`}
          accept={IMAGE_TYPES.join(",")}
          className="sr-only"
          onChange={(e) => {
            pick(e.target.files?.[0])
            e.target.value = ""
          }}
        />
        {w.logo_url && (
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

export function NameDialog({ w, onClose }: { w: Workspace; onClose: () => void }) {
  const { t } = useLingui()
  const [name, setName] = useState(w.name)
  const save = useSaveWorkspace()
  return (
    <LinkForm
      title={t`Workspace name`}
      submit={<Trans>Save</Trans>}
      busy={save.isPending}
      ready={!!name.trim()}
      error={save.error}
      onSubmit={() => (name.trim() === w.name ? onClose() : save.mutate({ name: name.trim() }, { onSuccess: onClose }))}
      onClose={onClose}
    >
      <TextField
        id="workspace-name"
        label={<Trans>Name</Trans>}
        hint={<Trans>Up to 80 characters; the change shows for every member at once.</Trans>}
        maxLength={80}
        autoFocus
        value={name}
        onChange={setName}
      />
    </LinkForm>
  )
}

function weekOf(start: WeekStart, today: string) {
  const [y, m, d] = today.split("-").map(Number)
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  const first = { sunday: 0, monday: 1, saturday: 6 }[start]
  const from = addDays(today, -((dow - first + 7) % 7))
  return [from, addDays(from, 6)] as const
}

export function useWeekday() {
  const { i18n } = useLingui()
  return (start: WeekStart) =>
    new Intl.DateTimeFormat(i18n.locale, { weekday: "long", timeZone: "UTC" }).format(
      new Date(Date.UTC(2023, 0, { sunday: 1, monday: 2, saturday: 7 }[start]))
    )
}

export function ReportsDialog({ w, onClose }: { w: Workspace; onClose: () => void }) {
  const { t, i18n } = useLingui()
  const now = w.timezone ?? ""
  const [zone, setZone] = useState(now || browserZone())
  const [week, setWeek] = useState<WeekStart>(w.week_start)
  const [today] = useState(() => localParts(browserZone(), new Date()).date)
  const save = useSaveWorkspace()
  const day = useWeekday()
  const [from, to] = weekOf(week, today)
  const range = new Intl.DateTimeFormat(i18n.locale, { day: "numeric", month: "long", timeZone: "UTC" }).formatRange(
    new Date(`${from}T00:00:00Z`),
    new Date(`${to}T00:00:00Z`)
  )
  return (
    <LinkForm
      title={t`Report days`}
      description={<Trans>The change also splits past reports by the new day and zone.</Trans>}
      submit={<Trans>Save</Trans>}
      busy={save.isPending}
      ready={!!zone}
      error={save.error}
      onSubmit={() =>
        zone === now && week === w.week_start
          ? onClose()
          : save.mutate({ timezone: zone, week_start: week }, { onSuccess: onClose })
      }
      onClose={onClose}
    >
      <LinkField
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
        <ZoneInput id="workspace-zone" value={zone} onChange={setZone} />
      </LinkField>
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
            { value: "monday", title: day("monday") },
            { value: "sunday", title: day("sunday") },
            { value: "saturday", title: day("saturday") },
          ]}
        />
        <p className="text-[13px] text-muted-foreground">
          <Trans>This week shows in reports as {range}.</Trans>
        </p>
      </div>
    </LinkForm>
  )
}
