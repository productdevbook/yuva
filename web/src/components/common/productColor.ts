import { colorFor } from "@/components/common/Avatar"
import type { Inbox } from "@/lib/api"

export function productColor(inbox: Pick<Inbox, "id" | "branding">) {
  return inbox.branding.color || colorFor(inbox.id)
}
