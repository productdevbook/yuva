import { Trans, useLingui } from "@lingui/react/macro"
import { useEffect, useRef, useState } from "react"

import { hostOf, useSlaText, useSourceText } from "@/components/common"
import { useEnumText } from "@/components/common/text"
import { FilterField, type ActiveFilter } from "@/components/shell/FilterChips"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Separator } from "@/components/ui/separator"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useConversationFieldList } from "@/features/fields/ConversationFields"
import { fieldFilterText } from "@/features/fields/FieldFilter"
import { isWaiting, rememberInbox, useRememberedInbox, type Chip } from "@/features/inbox/ChatList"
import { useInboxFilter } from "@/features/inbox/inboxFilter"
import { setListQuery, useListSearch } from "@/features/inbox/listSearch"
import { SourceFilter, sourceFilters, useOpenOnly, useOrigin, useSourceFilter } from "@/features/inbox/SourceFilter"
import { useActiveView, type ActiveView } from "@/features/inbox/views/useActiveView"
import { useDebounced } from "@/hooks/use-debounced"
import { useLatest } from "@/hooks/use-latest"
import type { ChannelKind, ConversationListItem, ConversationStatus } from "@/lib/api"
import type { ConversationFilters } from "@/lib/keys"
import { isSupport, useInboxes, useLabels, useTeams } from "@/lib/workspace"

export type Order = "newest" | "oldest" | "sla_due"

type StatusPick = ConversationStatus | "any"

const STATUS_PICKS: StatusPick[] = ["any", "open", "pending", "snoozed", "closed"]

const CHANNELS: ("all" | ChannelKind)[] = ["all", "email", "chat", "app"]

const chipFilters: Record<Chip, ConversationFilters> = {
  waiting: { status: ["open"] },
  all: {},
  mine: { status: ["open"], assignee: "me" },
  teams: { status: ["open"], team: "mine" },
  unassigned: { status: ["open"], assignee: "unassigned" },
  snoozed: { status: ["snoozed"] },
  done: { status: ["closed"] },
  spam: { spam: true },
  trash: { trashed: true, kind: undefined },
}

export function useListFilters(chip: Chip, order: Order) {
  const { query } = useListSearch()
  const q = useDebounced(query.trim(), 250)
  const [sidebarInbox] = useInboxFilter()
  const chipInbox = useRememberedInbox()
  const inboxId = sidebarInbox || chipInbox
  const [unreadOnly, setUnreadOnly] = useState(false)
  const [labelId, setLabelId] = useState("")
  const [teamId, setTeamId] = useState("")
  const [statusPick, setStatusPick] = useState<StatusPick | null>(null)
  const view = useActiveView()
  const openOnly = useOpenOnly()
  const [source, setSource] = useSourceFilter()
  const [origin] = useOrigin()
  const sort: Order = view.id && view.sla ? "sla_due" : order

  const [shownChip, setShownChip] = useState(chip)
  if (shownChip !== chip) {
    setShownChip(chip)
    setStatusPick(null)
  }
  const seenView = useRef(view.id)
  const changeView = useLatest(() => {
    setSource({})
    if (view.id) setListQuery(view.q)
  })
  useEffect(() => {
    const was = seenView.current
    seenView.current = view.id
    if (!view.id && !was) return
    setLabelId("")
    setTeamId("")
    setStatusPick(null)
    setUnreadOnly(false)
    changeView.current()
  }, [view.id, changeView])

  const narrowed =
    !!origin ||
    !!source.source ||
    !!source.site ||
    !!source.broadcast ||
    !!source.field ||
    !!source.sla ||
    !!labelId ||
    !!teamId ||
    statusPick !== null ||
    !!chipInbox
  const own = { ...sourceFilters(source), origin }
  const picked: Pick<ConversationFilters, "status"> =
    statusPick === null ? {} : { status: statusPick === "any" ? undefined : [statusPick] }
  const filters: ConversationFilters = view.base
    ? {
        kind: ["conversation"],
        ...view.base,
        ...Object.fromEntries(
          Object.entries({
            ...own,
            inbox_id: inboxId || undefined,
            label_id: labelId || undefined,
            team_id: teamId || undefined,
          }).filter(([, v]) => v !== undefined)
        ),
        ...picked,
        fields: view.base.fields || own.fields ? { ...view.base.fields, ...own.fields } : undefined,
        sort: sort === "sla_due" ? "sla_due" : undefined,
        q: q || undefined,
        purpose: q ? view.base.purpose : (view.base.purpose ?? "support"),
      }
    : {
        kind: ["conversation"],
        ...(openOnly ? { status: ["open" as const] } : chipFilters[chip]),
        ...own,
        ...picked,
        inbox_id: inboxId || undefined,
        label_id: labelId || undefined,
        team_id: teamId || undefined,
        sort: sort === "sla_due" ? "sla_due" : undefined,
        q: q || undefined,
        purpose: q ? undefined : "support",
      }
  const keep = (c: ConversationListItem) =>
    (!unreadOnly || c.unread) &&
    (view.id !== null || openOnly || statusPick !== null || chip !== "waiting" || isWaiting(c))
  const scope = [
    origin,
    chip,
    view.id,
    q,
    inboxId,
    labelId,
    teamId,
    statusPick,
    unreadOnly,
    source.source,
    source.site,
    source.broadcast?.id,
    source.field?.key,
    source.field?.value,
    source.sla,
    sort,
  ].join("|")
  const clear = () => {
    setListQuery("")
    setLabelId("")
    setTeamId("")
    setStatusPick(null)
    setSource({})
    setUnreadOnly(false)
    rememberInbox("")
    view.clear()
  }
  return {
    chip,
    view,
    openOnly,
    q,
    inboxId,
    chipInbox,
    sidebarInbox,
    unreadOnly,
    setUnreadOnly,
    labelId,
    setLabelId,
    teamId,
    setTeamId,
    statusPick,
    setStatusPick,
    source,
    setSource,
    origin,
    sort,
    filters,
    keep,
    scope,
    narrowed,
    filtered: !!q || narrowed || unreadOnly,
    clear,
  }
}

export type ListFilters = ReturnType<typeof useListFilters>

export function inTrashOf(f: { view: ActiveView; chip: Chip }) {
  return f.view.base ? !!f.view.base.trashed : f.chip === "trash"
}

export function inSpamOf(f: { view: ActiveView; chip: Chip }) {
  return f.view.base ? !!f.view.base.spam && !f.view.base.trashed : f.chip === "spam"
}

export function ListFilterMenu({ f }: { f: ListFilters }) {
  const { t } = useLingui()
  const enumText = useEnumText()
  const sourceText = useSourceText()
  const labels = useLabels().data ?? []
  const teams = useTeams().data ?? []
  const products = (useInboxes().data ?? []).filter(isSupport)
  const trash = inTrashOf(f)
  const spam = inSpamOf(f)
  const viewStatus = (f.view.base?.status ?? (f.openOnly ? ["open"] : chipFilters[f.chip].status)) as
    | ConversationStatus[]
    | undefined
  const statusValue: StatusPick = f.statusPick ?? (viewStatus?.length === 1 ? viewStatus[0] : "any")
  const statusNames: Record<StatusPick, string> = { any: t`Any status`, ...enumText.status }
  const channel = f.source.source ?? "all"
  return (
    <div className="flex flex-col gap-2.5" data-testid="chips">
      <ToggleGroup
        value={[channel]}
        onValueChange={(v) => {
          const next = v[0] as (typeof CHANNELS)[number] | undefined
          if (!next) return
          f.setSource({ ...f.source, source: next === "all" ? undefined : next })
        }}
        aria-label={t`Channel`}
        size="sm"
        spacing={0}
        variant="outline"
        className="w-full"
        data-testid="channel-filter"
      >
        {CHANNELS.map((k) => (
          <ToggleGroupItem
            key={k}
            value={k}
            className="h-7 flex-1 px-2 text-caption font-normal aria-pressed:bg-muted aria-pressed:text-foreground"
            data-testid={`channel-${k}`}
          >
            {k === "all" ? <Trans>All</Trans> : sourceText[k]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {!trash && !spam && (
        <FilterField label={<Trans>Status</Trans>}>
          {(id) => (
            <NativeSelect
              id={id}
              size="sm"
              value={statusValue}
              onChange={(e) => f.setStatusPick(e.target.value as StatusPick)}
              className="w-36"
              data-testid="status-filter"
            >
              {STATUS_PICKS.map((s) => (
                <NativeSelectOption key={s} value={s}>
                  {statusNames[s]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FilterField>
      )}
      {products.length > 1 && !f.sidebarInbox && (
        <FilterField label={<Trans>Product</Trans>}>
          {(id) => (
            <NativeSelect
              id={id}
              size="sm"
              value={f.chipInbox}
              onChange={(e) => rememberInbox(e.target.value)}
              className="w-36"
              data-testid="product-filter"
            >
              <NativeSelectOption value="">{t`Every product`}</NativeSelectOption>
              {products.map((p) => (
                <NativeSelectOption key={p.id} value={p.id}>
                  {p.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FilterField>
      )}
      {labels.length > 0 && (
        <FilterField label={<Trans>Label</Trans>}>
          {(id) => (
            <NativeSelect
              id={id}
              size="sm"
              value={f.labelId}
              onChange={(e) => f.setLabelId(e.target.value)}
              className="w-36"
              data-testid="label-filter"
            >
              <NativeSelectOption value="">{t`Any label`}</NativeSelectOption>
              {labels.map((l) => (
                <NativeSelectOption key={l.id} value={l.id}>
                  {l.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FilterField>
      )}
      {teams.length > 0 && (
        <FilterField label={<Trans>Team</Trans>}>
          {(id) => (
            <NativeSelect
              id={id}
              size="sm"
              value={f.teamId}
              onChange={(e) => f.setTeamId(e.target.value)}
              className="w-36"
              data-testid="team-filter"
            >
              <NativeSelectOption value="">{t`Any team`}</NativeSelectOption>
              {teams.map((team) => (
                <NativeSelectOption key={team.id} value={team.id}>
                  {team.name}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          )}
        </FilterField>
      )}
      <FilterField label={<Trans>Unread only</Trans>}>
        {(id) => <Switch id={id} checked={f.unreadOnly} onCheckedChange={f.setUnreadOnly} data-testid="chip-unread" />}
      </FilterField>
      <Separator />
      <SourceFilter inboxId={f.inboxId} onChange={() => {}} types={false} />
    </div>
  )
}

export function useActiveFilters(f: ListFilters): ActiveFilter[] {
  const { t } = useLingui()
  const enumText = useEnumText()
  const sourceText = useSourceText()
  const slaText = useSlaText()
  const labels = useLabels().data ?? []
  const teams = useTeams().data ?? []
  const fields = useConversationFieldList()
  const product = (useInboxes().data ?? []).find((i) => i.id === f.chipInbox)
  const [, setOrigin] = useOrigin()
  const out: ActiveFilter[] = []
  const s = f.source
  if (product)
    out.push({
      key: "product",
      label: t`Product`,
      value: product.name,
      color: product.branding.color ?? "",
      onRemove: () => rememberInbox(""),
    })
  if (s.source)
    out.push({
      key: "channel",
      label: t`Channel`,
      value: sourceText[s.source],
      onRemove: () => f.setSource({ ...s, source: undefined }),
    })
  if (f.statusPick !== null)
    out.push({
      key: "status",
      label: t`Status`,
      value: f.statusPick === "any" ? t`Any status` : enumText.status[f.statusPick],
      onRemove: () => f.setStatusPick(null),
    })
  const label = labels.find((l) => l.id === f.labelId)
  if (label) out.push({ key: "label", label: t`Label`, value: label.name, onRemove: () => f.setLabelId("") })
  const team = teams.find((x) => x.id === f.teamId)
  if (team) out.push({ key: "team", label: t`Team`, value: team.name, onRemove: () => f.setTeamId("") })
  if (f.unreadOnly)
    out.push({ key: "unread", label: t`Read`, value: t`Unread only`, onRemove: () => f.setUnreadOnly(false) })
  if (f.origin)
    out.push({
      key: "origin",
      label: t`Origin`,
      value: f.origin === "outbound" ? t`Replies to mail we sent` : t`Support only`,
      onRemove: () => setOrigin(undefined),
    })
  if (s.site)
    out.push({
      key: "site",
      label: t`Site`,
      value: hostOf(s.site),
      onRemove: () => f.setSource({ ...s, site: undefined }),
    })
  if (s.broadcast)
    out.push({
      key: "broadcast",
      label: t`Broadcast`,
      value: s.broadcast.name,
      onRemove: () => f.setSource({ ...s, broadcast: undefined }),
    })
  if (s.sla)
    out.push({
      key: "sla",
      label: t`SLA`,
      value: slaText[s.sla],
      onRemove: () => f.setSource({ ...s, sla: undefined }),
    })
  const field = s.field && fields.find((x) => x.key === s.field?.key)
  if (field && s.field)
    out.push({
      key: "field",
      label: t`Field`,
      value: fieldFilterText(field, s.field.value, t`Yes`, t`No`),
      onRemove: () => f.setSource({ ...s, field: undefined }),
    })
  return out
}
