import type { Migration, MigrationLabelMapping, MigrationUpdate } from "@/lib/api"

export const KEEP_NAME = "__name"
export const SAME_INBOX = "__same"

export function sameAddress(a: string, b: string) {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

export function labelValue(l: Pick<MigrationLabelMapping, "action" | "label_id">) {
  return l.action === "existing" && l.label_id ? `existing:${l.label_id}` : l.action
}

export type MapDraft = {
  team: string[]
  people: Record<string, string>
  labels: Record<string, string>
  inboxes: Record<string, string>
  closeAll: boolean
  days: string
  keep: boolean
}

export function mapDraft(m: Migration): MapDraft {
  const o = m.options
  return {
    team: o.team_addresses,
    people: Object.fromEntries(o.people.map((p) => [p.address.toLowerCase(), p.member_id ?? KEEP_NAME])),
    labels: Object.fromEntries(o.labels.map((l) => [l.folder, labelValue(l)])),
    inboxes: Object.fromEntries((o.inboxes ?? []).map((i) => [i.folder, i.inbox_id])),
    closeAll: o.close_after_days === 0,
    days: String(o.close_after_days || 14),
    keep: o.keep_originals,
  }
}

export function mapBody({
  m,
  d,
  desk,
  inboxId,
  channelId,
  people,
  labels,
  inboxes,
}: {
  m: Migration
  d: MapDraft
  desk: boolean
  inboxId: string
  channelId: string
  people: [address: string, member: string][]
  labels: [folder: string, value: string][]
  inboxes: [folder: string, inbox: string][]
}): MigrationUpdate {
  return {
    inbox_id: inboxId,
    channel_id: channelId,
    options: {
      team_addresses: d.team,
      people: people.map(([address, id]) => (id === KEEP_NAME ? { address } : { address, member_id: id })),
      labels: labels.map(([folder, v]) =>
        v.startsWith("existing:")
          ? { folder, action: "existing", label_id: v.slice("existing:".length) }
          : { folder, action: v as "create" | "none" }
      ),
      close_after_days: desk
        ? m.options.close_after_days
        : d.closeAll
          ? 0
          : Math.max(1, Math.min(3650, Number(d.days) || 14)),
      keep_originals: d.keep,
      ...(desk
        ? { inboxes: inboxes.filter(([, id]) => id !== SAME_INBOX).map(([folder, inbox_id]) => ({ folder, inbox_id })) }
        : {}),
    },
  }
}
