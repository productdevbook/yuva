import { useLingui } from "@lingui/react/macro"

import type {
  BroadcastAudience,
  BroadcastAudienceExcluded,
  BroadcastAudienceRule,
  BroadcastAudienceRuleOp,
  BroadcastAudienceRuleType,
  BroadcastCondition,
  BroadcastConditionOp,
} from "@/lib/api"
import { useContactTags } from "@/lib/workspace"

const DAY_OPS = ["before", "after", "in_last_days", "not_in_last_days"] as const
export const OPS: BroadcastConditionOp[] = [
  "eq",
  "neq",
  "contains",
  "gt",
  "lt",
  "in",
  "exists",
  "not_exists",
  ...DAY_OPS,
]
export const RULE_OPS: Record<BroadcastAudienceRuleType, readonly BroadcastAudienceRuleOp[]> = {
  first_seen: DAY_OPS,
  last_active: DAY_OPS,
  clicked: ["clicked", "not_clicked"],
  tag: ["has", "has_not"],
}
export const ATTRIBUTE = /^[A-Za-z0-9_.-]{1,64}$/
export const MAX_LISTS = 10
export const MAX_CONDITIONS = 10
export const MAX_RULES = 10
export const MAX_RULE_TAGS = 10
export const MAX_DAYS = 3650

type AnyOp = BroadcastConditionOp | BroadcastAudienceRuleOp

export function valueKind(op: AnyOp) {
  if (op === "before" || op === "after") return "date"
  if (op === "in_last_days" || op === "not_in_last_days") return "days"
  return "text"
}

export function valueFor(op: AnyOp, from: AnyOp, old: string) {
  const kind = valueKind(op)
  if (kind === valueKind(from)) return old
  return kind === "days" ? "30" : ""
}

export function useOpNames(): Record<BroadcastConditionOp, string> {
  const { t } = useLingui()
  return {
    eq: t`is`,
    neq: t`is not`,
    contains: t`contains`,
    gt: t`is more than`,
    lt: t`is less than`,
    in: t`is one of`,
    exists: t`is set`,
    not_exists: t`is not set`,
    before: t`is before`,
    after: t`is after`,
    in_last_days: t`is in the last … days`,
    not_in_last_days: t`is not in the last … days`,
  }
}

export function useExcludedNames(): Record<keyof BroadcastAudienceExcluded, string> {
  const { t } = useLingui()
  return {
    unsubscribed: t`Unsubscribed`,
    pending: t`Not confirmed yet`,
    suppressed: t`Bounced or reported as spam`,
    opted_out: t`Objected to all mail`,
    blocked: t`Blocked contacts`,
    filtered: t`Left out by a condition or language`,
    duplicate: t`On several lists, one mail each`,
  }
}

export function useConditionText() {
  const ops = useOpNames()
  return (c: BroadcastCondition) => {
    const what = c.op === "in" ? (c.values ?? []).join(", ") : (c.value ?? "")
    const op = ops[c.op]
    return (op.includes("…") ? [c.attribute, op.replace("…", what)] : [c.attribute, op, what]).filter(Boolean).join(" ")
  }
}

function dayValueValid(op: AnyOp, value = "") {
  if (valueKind(op) === "date") return /^\d{4}-\d\d-\d\d$/.test(value) && !Number.isNaN(Date.parse(value))
  return /^\d{1,4}$/.test(value) && Number(value) >= 1 && Number(value) <= MAX_DAYS
}

export function ruleValid(r: BroadcastAudienceRule) {
  if (r.type === "clicked") return !!r.broadcast_id
  if (r.type === "tag") return !!r.tag_ids?.length && r.tag_ids.length <= MAX_RULE_TAGS
  return dayValueValid(r.op, r.value)
}

export function blankRule(type: BroadcastAudienceRuleType): BroadcastAudienceRule {
  if (type === "clicked") return { type, op: "clicked" }
  if (type === "tag") return { type, op: "has", tag_ids: [] }
  return { type, op: "in_last_days", value: "30" }
}

export function useRuleNames() {
  const { t } = useLingui()
  const ops = useOpNames()
  const type: Record<BroadcastAudienceRuleType, string> = {
    first_seen: t`First seen`,
    last_active: t`Last active`,
    clicked: t`Clicked a broadcast`,
    tag: t`People tags`,
  }
  const op: Record<BroadcastAudienceRuleOp, string> = {
    before: ops.before,
    after: ops.after,
    in_last_days: ops.in_last_days,
    not_in_last_days: ops.not_in_last_days,
    clicked: t`clicked a link`,
    not_clicked: t`got it and clicked nothing`,
    has: t`is any of`,
    has_not: t`is none of`,
  }
  return { type, op }
}

export function conditionValid(c: BroadcastCondition) {
  if (!ATTRIBUTE.test(c.attribute)) return false
  if (c.op === "exists" || c.op === "not_exists") return true
  if (c.op === "in") return (c.values ?? []).length > 0
  if (valueKind(c.op) !== "text") return dayValueValid(c.op, c.value)
  return (c.value ?? "") !== ""
}

export function splitValues(raw: string) {
  return raw
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean)
    .slice(0, 50)
}

export function useGoneTagRules(enabled: boolean) {
  const tags = useContactTags(enabled).data
  const gone = (id: string) => !tags?.some((tag) => tag.id === id)
  return (rules: BroadcastAudienceRule[]) =>
    enabled && tags ? rules.flatMap((r, i) => (r.type === "tag" && r.tag_ids?.some(gone) ? [i] : [])) : []
}

export function audienceComplete(a: BroadcastAudience) {
  return a.conditions.every(conditionValid) && a.rules.every(ruleValid)
}

export function audienceInput(a: BroadcastAudience) {
  return {
    list_ids: a.list_ids,
    conditions: a.conditions.filter(conditionValid),
    rules: a.rules.filter(ruleValid),
    locales: a.locales,
  }
}
