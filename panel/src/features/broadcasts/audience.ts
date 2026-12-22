import { useLingui } from "@lingui/react/macro"

import type { BroadcastAudience, BroadcastAudienceExcluded, BroadcastCondition, BroadcastConditionOp } from "@/lib/api"

export const OPS: BroadcastConditionOp[] = ["eq", "neq", "contains", "gt", "lt", "in", "exists", "not_exists"]
export const ATTRIBUTE = /^[A-Za-z0-9_.-]{1,64}$/
export const MAX_LISTS = 10
export const MAX_CONDITIONS = 10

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

export function conditionValid(c: BroadcastCondition) {
  if (!ATTRIBUTE.test(c.attribute)) return false
  if (c.op === "exists" || c.op === "not_exists") return true
  if (c.op === "in") return (c.values ?? []).length > 0
  return (c.value ?? "") !== ""
}

export function splitValues(raw: string) {
  return raw
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean)
    .slice(0, 50)
}

export function audienceInput(a: BroadcastAudience) {
  return { list_ids: a.list_ids, conditions: a.conditions.filter(conditionValid), rules: a.rules, locales: a.locales }
}
