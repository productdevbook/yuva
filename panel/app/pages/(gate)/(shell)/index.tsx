import { useQueryString } from "@/hooks/use-query"
import { InboxRedirect, opensInbox } from "@/features/inbox/redirects"
import { OverviewPage } from "@/features/overview/OverviewPage"

export default function Start() {
  return opensInbox(useQueryString()) ? <InboxRedirect /> : <OverviewPage />
}
