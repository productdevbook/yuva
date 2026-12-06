import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { SubmitRow } from "@/components/SubmitRow"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { splitLines } from "@/features/analytics/domains"
import { useCreateShare, useShareActions } from "@/features/analytics/queries"
import { dayIn, endOfDayIn, SHARE_VIEWS, useShareViewNames } from "@/features/analytics/shareText"
import { useNow } from "@/hooks/use-now"
import {
  ApiError,
  type AnalyticsProperty,
  type AnalyticsShare,
  type AnalyticsShareCreated,
  type AnalyticsShareView,
} from "@/lib/api"

export function ShareDialog({
  p,
  share,
  onClose,
  onCreated,
}: {
  p: AnalyticsProperty
  share?: AnalyticsShare
  onClose: () => void
  onCreated: (c: AnalyticsShareCreated) => void
}) {
  const { t } = useLingui()
  const names = useShareViewNames()
  const timezone = p.timezone
  const create = useCreateShare(p.id)
  const { update } = useShareActions(p.id)
  const [name, setName] = useState(share?.name ?? "")
  const [views, setViews] = useState<AnalyticsShareView[]>(share?.views ?? ["overview"])
  const [locked, setLocked] = useState(share?.has_password ?? false)
  const [password, setPassword] = useState("")
  const [origins, setOrigins] = useState((share?.embed_origins ?? []).join("\n"))
  const before = share?.expires_at ? dayIn(Date.parse(share.expires_at), timezone) : ""
  const [expires, setExpires] = useState(before)
  const today = dayIn(useNow(60_000), timezone)
  const had = !!share?.has_password
  const list = splitLines(origins)
  const ready =
    !!name.trim() &&
    views.length > 0 &&
    (!locked || (had && !password) || password.length >= 8) &&
    list.length <= 20 &&
    (!expires || expires === before || expires >= today)
  const save = share ? update : create
  const submit = () => {
    const body = { name: name.trim(), views: SHARE_VIEWS.filter((v) => views.includes(v)) }
    if (!share)
      return create.mutate(
        {
          ...body,
          ...(locked ? { password } : {}),
          ...(list.length > 0 ? { embed_origins: list } : {}),
          ...(expires ? { expires_at: endOfDayIn(expires, timezone) } : {}),
        },
        { onSuccess: onCreated }
      )
    update.mutate(
      {
        shareId: share.id,
        body: {
          ...body,
          embed_origins: list,
          ...(!locked && had ? { password: null } : locked && password ? { password } : {}),
          ...(expires !== before ? { expires_at: expires ? endOfDayIn(expires, timezone) : null } : {}),
        },
      },
      { onSuccess: onClose }
    )
  }
  const limit = save.error instanceof ApiError && save.error.code === "share_limit"
  return (
    <PanelDialog
      title={share ? <Trans>Edit share link</Trans> : <Trans>New share link</Trans>}
      description={<Trans>Anyone with the link sees the views you pick, read-only, without signing in.</Trans>}
      onClose={onClose}
      className="max-h-[90svh] overflow-y-auto"
    >
      <form
        className="flex min-w-0 flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="share-name">
              <Trans>Name</Trans>
            </FieldLabel>
            <Input
              id="share-name"
              autoFocus
              maxLength={100}
              value={name}
              placeholder={t`Investors`}
              onChange={(e) => setName(e.target.value)}
            />
            <FieldDescription>
              <Trans>Only members see it, to tell links apart.</Trans>
            </FieldDescription>
          </Field>
          <FieldSet>
            <FieldLegend variant="label">
              <Trans>Views</Trans>
            </FieldLegend>
            <div className="grid grid-cols-2 gap-2.5">
              {SHARE_VIEWS.map((v) => (
                <Field key={v} orientation="horizontal">
                  <Checkbox
                    id={`share-${v}`}
                    checked={views.includes(v)}
                    onCheckedChange={(on) => setViews(on ? [...views, v] : views.filter((x) => x !== v))}
                  />
                  <FieldLabel htmlFor={`share-${v}`}>{names[v]}</FieldLabel>
                </Field>
              ))}
            </div>
            {views.length === 0 && (
              <FieldError>
                <Trans>Pick at least one view.</Trans>
              </FieldError>
            )}
          </FieldSet>
          <Field>
            <Field orientation="horizontal">
              <Checkbox id="share-locked" checked={locked} onCheckedChange={(on) => setLocked(on)} />
              <FieldLabel htmlFor="share-locked">
                <Trans>Ask for a password</Trans>
              </FieldLabel>
            </Field>
            {locked && (
              <Input
                type="password"
                autoComplete="new-password"
                maxLength={200}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={had ? t`Leave empty to keep the current one` : t`At least 8 characters`}
                aria-label={t`Password`}
              />
            )}
            {had && locked && password && (
              <FieldDescription>
                <Trans>A new password signs out everyone who unlocked the link.</Trans>
              </FieldDescription>
            )}
          </Field>
          <Field>
            <FieldLabel htmlFor="share-origins">
              <Trans>Sites that may embed it</Trans>
            </FieldLabel>
            <Textarea
              id="share-origins"
              dir="ltr"
              rows={2}
              value={origins}
              placeholder="https://example.com"
              onChange={(e) => setOrigins(e.target.value)}
            />
            <FieldDescription>
              <Trans>
                One per line, like https://example.com or https://*.example.com. Without any, no other site can show it
                in a frame.
              </Trans>
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="share-expires">
              <Trans>Expires</Trans>
            </FieldLabel>
            <Input
              id="share-expires"
              type="date"
              min={today}
              value={expires}
              onChange={(e) => setExpires(e.target.value)}
            />
            <FieldDescription>
              <Trans>
                The link stops working at the end of this day in {timezone}. Leave empty to keep it until revoked.
              </Trans>
            </FieldDescription>
          </Field>
        </FieldGroup>
        {limit ? (
          <FieldError>
            <Trans>A property can have at most 50 share links. Delete one first.</Trans>
          </FieldError>
        ) : (
          <ErrorAlert error={save.error} />
        )}
        <SubmitRow
          submit={share ? <Trans>Save</Trans> : <Trans>Make link</Trans>}
          busy={save.isPending}
          ready={ready}
          onCancel={onClose}
        />
      </form>
    </PanelDialog>
  )
}
