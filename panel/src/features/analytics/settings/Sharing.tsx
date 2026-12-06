import { Trans, useLingui } from "@lingui/react/macro"
import { EllipsisIcon, PlusIcon } from "lucide-react"
import { useState } from "react"

import { CopyText } from "@/components/CopyText"
import { ErrorAlert } from "@/components/ErrorAlert"
import { MenuButton } from "@/components/MenuButton"
import { PanelDialog } from "@/components/PanelDialog"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SelectList } from "@/components/SelectList"
import { SettingsPart } from "@/components/SettingsPart"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DialogFooter } from "@/components/ui/dialog"
import { DropdownMenuGroup, DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { useShareActions, useShares } from "@/features/analytics/queries"
import { ShareDialog } from "@/features/analytics/settings/ShareDialog"
import { formatInZone, useShareViewNames } from "@/features/analytics/shareText"
import { useNow } from "@/hooks/use-now"
import type { AnalyticsProperty, AnalyticsShare, AnalyticsShareCreated } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDate, formatDateTime } from "@/lib/format"
import { useSession } from "@/lib/session"
import { memberName, useMemberMap } from "@/lib/workspace"

function Created({ created, onClose }: { created: AnalyticsShareCreated; onClose: () => void }) {
  const { share, url, token } = created
  const title = share.name.replace(/&/g, "&amp;").replace(/"/g, "&quot;")
  return (
    <PanelDialog
      title={<Trans>Your new share link</Trans>}
      description={<Trans>Copy it now; it is not shown again. Lost links can only be revoked and made anew.</Trans>}
      onClose={onClose}
    >
      <div className="flex min-w-0 flex-col gap-3" dir="ltr">
        <CopyText value={url} />
        <CopyText value={token} />
        {share.embed_origins.length > 0 && (
          <CopyText
            value={`<iframe src="${url}" title="${title}" width="100%" height="900" style="border:0" loading="lazy"></iframe>`}
          />
        )}
      </div>
      <DialogFooter>
        <Button onClick={onClose}>
          <Trans>I saved it</Trans>
        </Button>
      </DialogFooter>
    </PanelDialog>
  )
}

function ShareDetails({ s, timezone }: { s: AnalyticsShare; timezone: string }) {
  const { t, i18n } = useLingui()
  const names = useShareViewNames()
  const members = useMemberMap()
  const maker = s.created_by ? members.get(s.created_by) : undefined
  const by = maker ? memberName(maker) : ""
  const created = formatDate(s.created_at, i18n.locale)
  const viewed = s.last_viewed_at ? formatDateTime(s.last_viewed_at, i18n.locale) : ""
  const expires = s.expires_at ? formatInZone(s.expires_at, i18n.locale, timezone) : ""
  const parts = [
    `${s.token_prefix}…`,
    by ? t`Made ${created} by ${by}` : t`Made ${created}`,
    viewed ? t`last opened ${viewed}` : t`never opened`,
    expires && t`Expires ${expires}`,
    s.has_password && t`Password`,
    ...s.embed_origins,
  ]
  return (
    <span className="flex flex-col whitespace-normal">
      <span>{s.views.map((v) => names[v]).join(", ")}</span>
      <span>{parts.filter(Boolean).join(" · ")}</span>
    </span>
  )
}

export function Sharing({ p }: { p: AnalyticsProperty }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const list = useShares(p.id)
  const { revoke, remove } = useShareActions(p.id)
  const [editing, setEditing] = useState<AnalyticsShare | "new" | null>(null)
  const [created, setCreated] = useState<AnalyticsShareCreated | null>(null)
  const [confirm, dialog] = useConfirm()
  const now = useNow(60_000)
  const items = list.data ?? []
  const bulk = (run: (s: AnalyticsShare) => Promise<unknown>) => async (id: string) => {
    const share = items.find((s) => s.id === id)
    if (share) await run(share)
  }
  const menu = (s: AnalyticsShare) => {
    const name = s.name
    return (
      <MenuButton
        align="end"
        button={
          <Button variant="ghost" size="icon" aria-label={t`Actions for ${name}`}>
            <EllipsisIcon />
          </Button>
        }
      >
        <DropdownMenuGroup>
          {!s.revoked_at && (
            <>
              <DropdownMenuItem onClick={() => setEditing(s)}>
                <Trans>Edit</Trans>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() =>
                  confirm({
                    title: <Trans>Revoke {name}?</Trans>,
                    description: <Trans>The link stops working at once and stays in the list.</Trans>,
                    confirm: <Trans>Revoke</Trans>,
                    run: () => revoke.mutate(s),
                  })
                }
              >
                <Trans>Revoke</Trans>
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuItem
            variant="destructive"
            onClick={() =>
              confirm({
                title: <Trans>Delete {name}?</Trans>,
                description: <Trans>The link stops working at once and leaves the list.</Trans>,
                confirm: <Trans>Delete</Trans>,
                run: () => remove.mutate(s),
              })
            }
          >
            <Trans>Delete</Trans>
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </MenuButton>
    )
  }
  const state = (s: AnalyticsShare) =>
    s.revoked_at ? (
      <Badge variant="outline">
        <Trans>Revoked</Trans>
      </Badge>
    ) : !s.active || (s.expires_at && Date.parse(s.expires_at) <= now) ? (
      <Badge variant="outline">
        <Trans>Expired</Trans>
      </Badge>
    ) : null
  return (
    <SettingsPart
      title={<Trans>Share links</Trans>}
      text={
        <Trans>
          A link shows only its views of this property, read-only, without filters or segments. Revoking or deleting it
          stops it at once.
        </Trans>
      }
    >
      {canManage && (
        <Button variant="outline" className="self-start" onClick={() => setEditing("new")}>
          <PlusIcon data-icon="inline-start" />
          <Trans>New link</Trans>
        </Button>
      )}
      <ErrorAlert error={list.error ?? revoke.error ?? remove.error} />
      {list.isPending ? (
        <RowSkeletons count={2} />
      ) : items.length > 0 ? (
        <SelectList
          label={t`Share links`}
          rows={items.map((s) => ({
            id: s.id,
            name: s.name,
            text: <ShareDetails s={s} timezone={p.timezone} />,
            end: (
              <>
                {state(s)}
                {canManage && menu(s)}
              </>
            ),
          }))}
          remove={
            canManage
              ? {
                  description: <Trans>The links stop working at once and leave the list.</Trans>,
                  run: bulk(remove.mutateAsync),
                }
              : undefined
          }
          other={{
            label: t`Revoke`,
            description: <Trans>The links stop working at once and stay in the list.</Trans>,
            run: bulk(revoke.mutateAsync),
          }}
        />
      ) : (
        !canManage && (
          <p className="text-sm">
            <Trans>No share links yet. Owners and admins make them.</Trans>
          </p>
        )
      )}
      {editing && (
        <ShareDialog
          p={p}
          share={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
          onCreated={(c) => {
            setEditing(null)
            setCreated(c)
          }}
        />
      )}
      {created && <Created created={created} onClose={() => setCreated(null)} />}
      {dialog}
    </SettingsPart>
  )
}
