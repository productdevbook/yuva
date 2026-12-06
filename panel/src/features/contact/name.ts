import { useLingui } from "@lingui/react/macro"

import type { Contact } from "@/lib/api"

export function contactName(c: Pick<Contact, "name" | "emails" | "external_ids">, fallback: string) {
  return c.name || c.emails[0] || c.external_ids[0]?.external_id || fallback
}

export function usePersonName() {
  const { t } = useLingui()
  return (c: Pick<Contact, "name" | "emails" | "external_ids">) => contactName(c, t`Unnamed contact`)
}
