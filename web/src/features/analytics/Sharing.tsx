import { Trans, useLingui } from "@lingui/react/macro"
import { LockIcon, PencilIcon, PlusIcon, Share2Icon, Trash2Icon } from "lucide-react"
import { useState } from "react"

import { CodeBlock, CodeLine, ErrorLine, useConfirm } from "@/components/common"
import { formatDate, formatDateTime } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { splitLines } from "@/features/analytics/NewProperty"
import { useCreateShare, useShareActions, useShares } from "@/features/analytics/queries"
import { useAnalyticsText } from "@/features/analytics/text"
import { EachBulkBar } from "@/components/common/EachBulk"
import { EmptyView } from "@/components/common/EmptyView"
import { ListRow, type RowCheck } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { ToneChip } from "@/components/common/ToneChip"
import { useSelection } from "@/hooks/use-selection"
import { Field, Section } from "@/components/common/FormParts"
import { useNow } from "@/hooks/use-now"
import {
  ApiError,
  type AnalyticsProperty,
  type AnalyticsShare,
  type AnalyticsShareCreated,
  type AnalyticsShareView,
} from "@/lib/api"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"
import { useMemberMap } from "@/lib/workspace"

export const SHARE_VIEWS: AnalyticsShareView[] = [
  "overview",
  "realtime",
  "pages",
  "sources",
  "locations",
  "devices",
  "events",
  "goals",
]

export function useShareViewNames(): Record<AnalyticsShareView, string> {
  const { t } = useLingui()
  const text = useAnalyticsText()
  return {
    overview: t`Overview`,
    realtime: t`Realtime`,
    pages: text.title.pages,
    sources: t`Sources`,
    locations: t`Locations`,
    devices: t`Devices`,
    events: t`Events`,
    goals: t`Goals`,
  }
}

function zoneParts(ms: number, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(ms))
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "0"
  return { y: get("year"), m: get("month"), d: get("day"), h: +get("hour"), min: +get("minute"), s: +get("second") }
}

function dayIn(ms: number, tz: string) {
  const p = zoneParts(ms, tz)
  return `${p.y}-${p.m}-${p.d}`
}

function offsetAt(ms: number, tz: string) {
  const p = zoneParts(ms, tz)
  return Date.UTC(+p.y, +p.m - 1, +p.d, p.h, p.min, p.s) - Math.floor(ms / 1000) * 1000
}

function endOfDayIn(day: string, tz: string) {
  const wall = Date.parse(`${day}T23:59:59Z`)
  const first = wall - offsetAt(wall, tz)
  return new Date(wall - offsetAt(first, tz)).toISOString()
}

export function formatInZone(iso: string, locale: string, tz: string) {
  const at = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(
    new Date(iso)
  )
  return `${at} (${tz})`
}

function ShareDialog({
  propertyId,
  timezone,
  share,
  onClose,
  onCreated,
}: {
  propertyId: string
  timezone: string
  share?: AnalyticsShare
  onClose: () => void
  onCreated: (c: AnalyticsShareCreated) => void
}) {
  const { t } = useLingui()
  const names = useShareViewNames()
  const create = useCreateShare(propertyId)
  const { update } = useShareActions(propertyId)
  const [name, setName] = useState(share?.name ?? "")
  const [views, setViews] = useState<AnalyticsShareView[]>(share?.views ?? ["overview"])
  const [locked, setLocked] = useState(share?.has_password ?? false)
  const [password, setPassword] = useState("")
  const [origins, setOrigins] = useState((share?.embed_origins ?? []).join("\n"))
  const [expires, setExpires] = useState(share?.expires_at ? dayIn(Date.parse(share.expires_at), timezone) : "")
  const now = useNow(60_000)
  const today = dayIn(now, timezone)
  const keepsPassword = !!share?.has_password && locked && !password
  const passwordOk = !locked || keepsPassword || password.length >= 8
  const list = splitLines(origins)
  const valid = !!name.trim() && views.length > 0 && passwordOk && list.length <= 20 && (!expires || expires >= today)
  const save = share ? update : create
  const submit = () => {
    const ordered = SHARE_VIEWS.filter((v) => views.includes(v))
    if (!share) {
      create.mutate(
        {
          name: name.trim(),
          views: ordered,
          ...(locked ? { password } : {}),
          ...(list.length ? { embed_origins: list } : {}),
          ...(expires ? { expires_at: endOfDayIn(expires, timezone) } : {}),
        },
        { onSuccess: onCreated }
      )
      return
    }
    const before = share.expires_at ? dayIn(Date.parse(share.expires_at), timezone) : ""
    update.mutate(
      {
        shareId: share.id,
        body: {
          name: name.trim(),
          views: ordered,
          embed_origins: list,
          ...(!locked && share.has_password ? { password: null } : locked && password ? { password } : {}),
          ...(expires !== before ? { expires_at: expires ? endOfDayIn(expires, timezone) : null } : {}),
        },
      },
      { onSuccess: onClose }
    )
  }
  const limit = save.error instanceof ApiError && save.error.code === "share_limit"
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid="share-dialog">
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid && !save.isPending) submit()
          }}
        >
          <DialogHeader>
            <DialogTitle>{share ? <Trans>Edit share link</Trans> : <Trans>New share link</Trans>}</DialogTitle>
            <DialogDescription>
              <Trans>Anyone with the link sees the views you pick, read-only, without signing in.</Trans>
            </DialogDescription>
          </DialogHeader>
          <Field
            label={<Trans>Name</Trans>}
            htmlFor="share-name"
            hint={<Trans>Only members see it, to tell links apart.</Trans>}
          >
            <Input
              id="share-name"
              required
              maxLength={100}
              value={name}
              placeholder={t`Investors`}
              onChange={(e) => setName(e.target.value)}
              data-testid="share-name"
            />
          </Field>
          <Field label={<Trans>Views</Trans>}>
            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5">
              {SHARE_VIEWS.map((v) => (
                <Label key={v} className="font-normal" data-testid={`share-view-${v}`}>
                  <Checkbox
                    checked={views.includes(v)}
                    onCheckedChange={(on) => setViews(on ? [...views, v] : views.filter((x) => x !== v))}
                    aria-invalid={views.length === 0 || undefined}
                  />
                  {names[v]}
                </Label>
              ))}
            </div>
            {views.length === 0 && (
              <p role="alert" className="text-small text-bad">
                <Trans>Pick at least one view.</Trans>
              </p>
            )}
          </Field>
          <div className="flex flex-col gap-2.5">
            <Label className="font-normal" data-testid="share-locked">
              <Checkbox checked={locked} onCheckedChange={(on) => setLocked(!!on)} />
              <Trans>Ask for a password</Trans>
            </Label>
            {locked && (
              <Input
                type="password"
                autoComplete="new-password"
                minLength={share?.has_password ? undefined : 8}
                maxLength={200}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={share?.has_password ? t`Leave empty to keep the current one` : t`At least 8 characters`}
                aria-label={t`Password`}
                data-testid="share-password"
              />
            )}
            {share?.has_password && locked && password && (
              <p className="text-small text-faint">
                <Trans>A new password signs out everyone who unlocked the link.</Trans>
              </p>
            )}
          </div>
          <Field
            label={<Trans>Sites that may embed it</Trans>}
            htmlFor="share-origins"
            hint={
              <Trans>
                One per line, like https://example.com or https://*.example.com. Without any, no other site can show it
                in a frame.
              </Trans>
            }
          >
            <Textarea
              id="share-origins"
              dir="ltr"
              rows={2}
              value={origins}
              onChange={(e) => setOrigins(e.target.value)}
              placeholder="https://example.com"
              data-testid="share-origins"
            />
          </Field>
          <Field
            label={<Trans>Expires</Trans>}
            htmlFor="share-expires"
            hint={
              <Trans>
                The link stops working at the end of this day in {timezone}. Leave empty to keep it until revoked.
              </Trans>
            }
          >
            <div className="flex items-center gap-2">
              <Input
                id="share-expires"
                type="date"
                className="w-44"
                min={today}
                value={expires}
                onChange={(e) => setExpires(e.target.value)}
                data-testid="share-expires"
              />
              {expires && (
                <Button type="button" variant="plain" size="bar" onClick={() => setExpires("")}>
                  <Trans>Clear</Trans>
                </Button>
              )}
            </div>
          </Field>
          {limit ? (
            <p role="alert" className="text-body text-bad">
              <Trans>A property can have at most 50 share links. Delete one first.</Trans>
            </p>
          ) : (
            <ErrorLine error={save.error} />
          )}
          <DialogFooter>
            <Button type="button" variant="line" onClick={onClose}>
              <Trans>Cancel</Trans>
            </Button>
            <Button variant="ink" type="submit" disabled={!valid || save.isPending} data-testid="share-save">
              {share ? <Trans>Save</Trans> : <Trans>Make link</Trans>}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CreatedDialog({ created, onClose }: { created: AnalyticsShareCreated; onClose: () => void }) {
  const embed = created.share.embed_origins.length > 0
  const snippet = `<iframe src="${created.url}" title="${created.share.name.replace(/"/g, "&quot;")}" width="100%" height="900" style="border:0" loading="lazy"></iframe>`
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg" data-testid="share-created">
        <DialogHeader>
          <DialogTitle>
            <Trans>Your new share link</Trans>
          </DialogTitle>
          <DialogDescription>
            <Trans>Copy it now; it is not shown again. Lost links can only be revoked and made anew.</Trans>
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-w-0 flex-col gap-2">
          <Label>
            <Trans>Link</Trans>
          </Label>
          <CodeLine value={created.url} testId="share-url" />
        </div>
        <div className="flex min-w-0 flex-col gap-2">
          <Label>
            <Trans>Token</Trans>
          </Label>
          <CodeLine value={created.token} testId="share-token" />
        </div>
        {embed && (
          <div className="flex min-w-0 flex-col gap-2">
            <Label>
              <Trans>Embed</Trans>
            </Label>
            <CodeBlock value={snippet} testId="share-embed" />
          </div>
        )}
        <DialogFooter>
          <Button variant="ink" onClick={onClose}>
            <Trans>I saved it</Trans>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ShareRow({
  s,
  timezone,
  now,
  check,
  onEdit,
  onRevoke,
  onDelete,
}: {
  s: AnalyticsShare
  timezone: string
  now: number
  check?: RowCheck
  onEdit?: () => void
  onRevoke?: () => void
  onDelete?: () => void
}) {
  const { t, i18n } = useLingui()
  const names = useShareViewNames()
  const members = useMemberMap()
  const creator = s.created_by ? members.get(s.created_by) : undefined
  const by = creator ? creator.name || creator.email : null
  const created = formatDate(s.created_at, i18n.locale)
  const viewed = s.last_viewed_at ? formatDateTime(s.last_viewed_at, i18n.locale) : null
  const expires = s.expires_at ? formatInZone(s.expires_at, i18n.locale, timezone) : null
  const expired = !s.revoked_at && !!s.expires_at && Date.parse(s.expires_at) <= now
  const status = s.revoked_at ? (
    <ToneChip testId="share-status">
      <Trans>Revoked</Trans>
    </ToneChip>
  ) : s.active && !expired ? (
    <ToneChip tone="ok" testId="share-status">
      <Trans>Active</Trans>
    </ToneChip>
  ) : (
    <ToneChip tone="warn" testId="share-status">
      <Trans>Expired</Trans>
    </ToneChip>
  )
  return (
    <ListRow
      variant="two-line"
      testId="share-row"
      check={check}
      dim={!s.active}
      className={cn(!s.active && "opacity-70")}
      sender={
        <>
          {s.name} <code className="font-mono text-caption font-normal text-faint">{s.token_prefix}…</code>
        </>
      }
      labels={
        <>
          {s.has_password && (
            <LockIcon className="size-3.5 text-faint" aria-label={t`Password`} data-testid="share-has-password" />
          )}
          {status}
        </>
      }
      meta={
        <span className={cn(expired && "text-bad")}>
          {expires ? <Trans>Expires {expires}</Trans> : <Trans>Never expires</Trans>}
        </span>
      }
      title={s.views.map((v) => names[v]).join(", ")}
      secondary={
        <>
          {s.embed_origins.length > 0 && (
            <span dir="ltr">
              {s.embed_origins.join(", ")}
              {" · "}
            </span>
          )}
          {by ? (
            <Trans>
              Made {created} by {by}
            </Trans>
          ) : (
            <Trans>Made {created}</Trans>
          )}
          {" · "}
          {viewed ? <Trans>last opened {viewed}</Trans> : <Trans>never opened</Trans>}
        </>
      }
      action={
        (onEdit || onRevoke || onDelete) && (
          <span className="flex items-center gap-1">
            {onEdit && !s.revoked_at && (
              <Button variant="plain" size="icon-bar" aria-label={t`Edit`} title={t`Edit`} onClick={onEdit}>
                <PencilIcon />
              </Button>
            )}
            {onRevoke && !s.revoked_at && (
              <Button variant="plain" size="bar" onClick={onRevoke} data-testid="share-revoke">
                <Trans>Revoke</Trans>
              </Button>
            )}
            {onDelete && (
              <Button
                variant="plain"
                size="icon-bar"
                aria-label={t`Delete`}
                title={t`Delete`}
                onClick={onDelete}
                data-testid="share-delete"
              >
                <Trash2Icon />
              </Button>
            )}
          </span>
        )
      }
    />
  )
}

export function Sharing({ p }: { p: AnalyticsProperty }) {
  const { canManage } = useSession()
  const list = useShares(p.id)
  const { revoke, remove } = useShareActions(p.id)
  const [editing, setEditing] = useState<AnalyticsShare | "new" | null>(null)
  const [created, setCreated] = useState<AnalyticsShareCreated | null>(null)
  const [ask, dialog] = useConfirm()
  const now = useNow(60_000)
  const items = list.data ?? []
  const { t } = useLingui()
  const selection = useSelection(canManage ? items.map((x) => x.id) : [], p.id)
  const byId = (id: string) => items.find((x) => x.id === id)
  return (
    <div className="flex flex-col gap-6" data-testid="analytics-sharing">
      <Section
        title={<Trans>Share links</Trans>}
        action={
          canManage && (
            <Button variant="ink" size="bar" onClick={() => setEditing("new")} data-testid="share-new">
              <PlusIcon />
              <Trans>New link</Trans>
            </Button>
          )
        }
        description={
          <Trans>
            A link shows only its views of this property, read-only, without filters or segments. Revoking or deleting
            it stops it at once.
          </Trans>
        }
      >
        <div className="overflow-hidden rounded-panel border border-hairline">
          {list.isPending ? (
            <div aria-busy>
              <ListSkeleton rows={3} />
            </div>
          ) : items.length === 0 ? (
            <EmptyView
              icon={<Share2Icon aria-hidden className="size-5 text-faint" />}
              title={
                canManage ? (
                  <Trans>No share links yet. Make one to show these numbers to people outside the workspace.</Trans>
                ) : (
                  <Trans>No share links yet. Owners and admins make them.</Trans>
                )
              }
            />
          ) : (
            <>
              {canManage && <SelectAllRow selection={selection} total={items.length} />}
              <ul className="m-0 flex list-none flex-col p-0 [&>li:last-child]:border-b-0">
                {items.map((s) => (
                  <ShareRow
                    timezone={p.timezone}
                    key={s.id}
                    s={s}
                    now={now}
                    check={
                      canManage
                        ? {
                            checked: selection.has(s.id),
                            selecting: selection.selecting || selection.count > 0,
                            name: s.name,
                            onToggle: (range) => selection.toggle(s.id, range),
                          }
                        : undefined
                    }
                    onEdit={canManage ? () => setEditing(s) : undefined}
                    onRevoke={
                      canManage
                        ? () => {
                            const name = s.name
                            ask({
                              title: <Trans>Revoke {name}?</Trans>,
                              description: <Trans>The link stops working at once and stays in the list.</Trans>,
                              confirm: <Trans>Revoke</Trans>,
                              run: () => revoke.mutate(s),
                            })
                          }
                        : undefined
                    }
                    onDelete={
                      canManage
                        ? () => {
                            const name = s.name
                            ask({
                              title: <Trans>Delete {name}?</Trans>,
                              description: <Trans>The link stops working at once and leaves the list.</Trans>,
                              confirm: <Trans>Delete</Trans>,
                              run: () => remove.mutate(s),
                            })
                          }
                        : undefined
                    }
                  />
                ))}
              </ul>
            </>
          )}
          <ErrorLine error={list.error ?? revoke.error ?? remove.error} className="px-4 py-3" />
        </div>
      </Section>
      {canManage && (
        <EachBulkBar
          selection={selection}
          name={(id) => byId(id)?.name ?? id}
          actions={[
            {
              key: "revoke",
              label: <Trans>Revoke</Trans>,
              title: t`Revoke the selected links`,
              confirm: {
                title: <Trans>Revoke the selected links ({selection.count})?</Trans>,
                description: <Trans>The links stop working at once and stay in the list.</Trans>,
                confirm: <Trans>Revoke</Trans>,
              },
              run: (id) => {
                const share = byId(id)
                return share ? revoke.mutateAsync(share) : Promise.reject(new Error("missing"))
              },
            },
            {
              key: "delete",
              label: <Trans>Delete</Trans>,
              title: t`Delete the selected links (Del)`,
              icon: <Trash2Icon aria-hidden />,
              bad: true,
              deletes: true,
              hotkey: "Delete",
              confirm: {
                title: <Trans>Delete the selected links ({selection.count})?</Trans>,
                description: <Trans>The links stop working at once and leave the list.</Trans>,
                confirm: <Trans>Delete</Trans>,
              },
              run: (id) => {
                const share = byId(id)
                return share ? remove.mutateAsync(share) : Promise.reject(new Error("missing"))
              },
            },
          ]}
        />
      )}
      {editing && (
        <ShareDialog
          propertyId={p.id}
          timezone={p.timezone}
          share={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onCreated={(c) => {
            setEditing(null)
            setCreated(c)
          }}
        />
      )}
      {created && <CreatedDialog created={created} onClose={() => setCreated(null)} />}
      {dialog}
    </div>
  )
}
