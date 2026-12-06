import { Navigate, useLocation, useParams } from "react-router"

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
  const { search, hash, state } = useLocation()
  const { conversationId, box, folder } = useParams()
  const params = new URLSearchParams(search)
  if (from === "assistants" && params.get("show") === "apps") return <Navigate to="/settings/connected-apps" replace />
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
    params.delete("status")
  }
  const query = params.toString()
  return (
    <Navigate
      to={{ pathname: `/inbox${conversationId ? `/${conversationId}` : ""}`, search: query ? `?${query}` : "", hash }}
      state={state}
      replace
    />
  )
}
