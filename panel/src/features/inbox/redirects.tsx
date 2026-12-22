import { useRoute, useRouter } from "@hamur/adapter-react"
import { useEffect } from "react"

import { useQueryParams } from "@/hooks/use-query"
import { address } from "@/lib/address"

const folderViews: Record<string, string> = {
  starred: "starred",
  snoozed: "snoozed",
  sent: "sent",
  drafts: "drafts",
  scheduled: "scheduled",
  archive: "done",
  trash: "trash",
}

const NOT_INBOX = ["signup", "workspace", "workspace_id"]

export function opensInbox(search: string) {
  return [...new URLSearchParams(search).keys()].some((key) => !NOT_INBOX.includes(key))
}

function rename(params: URLSearchParams, from: string, to: string) {
  const value = params.get(from)
  params.delete(from)
  if (value && !params.has(to)) params.set(to, value)
}

export function InboxRedirect({ from }: { from?: "mail" | "feedback" | "mentions" | "assistants" }) {
  const route = useRoute()
  const { hash, state } = route
  const { conversationId, box, folder } = route.params as { conversationId?: string; box?: string; folder?: string }
  const { replace } = useRouter()
  const params = new URLSearchParams(useQueryParams())
  const apps = from === "assistants" && params.get("show") === "apps"
  if (from === "mentions" || from === "assistants") {
    params.set("view", from === "mentions" ? "mentions" : "suggested")
    rename(params, "show", from === "mentions" ? "seen" : "author")
  }
  if (from === "mail") {
    params.set("kind", "mail")
    if (box && box !== "all") params.set("product", box)
    const view = folderViews[folder ?? ""]
    if (view) params.set("view", view)
  }
  if (from === "feedback") {
    params.set("kind", "feedback")
    if (params.get("status") === "resolved") params.set("view", "done")
    params.delete("status")
    params.delete("thread")
    rename(params, "type", "category")
    rename(params, "inbox", "product")
  }
  if (!from) {
    rename(params, "box", "view")
    rename(params, "inbox_id", "product")
    rename(params, "message_id", "m")
    params.delete("status")
  }
  const to = apps
    ? "/settings/connected-apps"
    : address(`/inbox${conversationId ? `/${conversationId}` : ""}`, params, hash)
  useEffect(() => {
    void replace(to, { block: false, ...(!apps && { state }) })
  }, [replace, to, apps, state])
  return null
}
