import { useHelpCenters } from "@/features/help/centerQueries"
import { useBoards } from "@/features/roadmap/queries"
import { useChangelogs } from "@/features/changelog/queries"
import { useDocsSites } from "@/features/docs/queries"
import { useStatusPages } from "@/features/status/queries"
import { useInScope } from "@/features/public/usePublicPage"
import type { Changelog, HelpCenter, StatusPage } from "@/lib/api"
import type { components } from "@/lib/schema.gen"
import type { Board } from "@/features/roadmap/queries"

type DocsSite = components["schemas"]["DocsSite"]

export type PublicKind = "help" | "updates" | "roadmap" | "status" | "docs"

export type PublicItem =
  | { kind: "help"; page: HelpCenter }
  | { kind: "updates"; page: Changelog }
  | { kind: "roadmap"; page: Board }
  | { kind: "status"; page: StatusPage }
  | { kind: "docs"; page: DocsSite }

export const PUBLIC_ROOT: Record<PublicKind, string> = {
  help: "/knowledge",
  updates: "/updates",
  roadmap: "/board",
  status: "/status",
  docs: "/docs",
}

export function publicKey(item: PublicItem) {
  return item.kind === "docs" ? `docs:${item.page.origin}` : `${item.kind}:${item.page.id}`
}

export function isPublished(item: PublicItem) {
  return item.kind === "docs" || item.page.published
}

export function waitingCount(item: PublicItem) {
  switch (item.kind) {
    case "help":
      return item.page.counts.articles - item.page.counts.published_articles
    case "updates":
      return item.page.counts.entries - item.page.counts.published - item.page.counts.scheduled
    case "roadmap":
      return item.page.counts.pending
    case "docs":
      return item.page.unanswered_threads + item.page.pending_posts
    case "status":
      return 0
  }
}

export function usePublicPages() {
  const inScope = useInScope()
  const help = useHelpCenters()
  const updates = useChangelogs()
  const roadmap = useBoards()
  const status = useStatusPages()
  const docs = useDocsSites("", 30)
  const queries = [help, updates, roadmap, status, docs]
  const items: PublicItem[] = [
    ...(help.data ?? []).map((page) => ({ kind: "help" as const, page })),
    ...(docs.data ?? []).map((page) => ({ kind: "docs" as const, page })),
    ...(updates.data ?? []).map((page) => ({ kind: "updates" as const, page })),
    ...(roadmap.data ?? []).map((page) => ({ kind: "roadmap" as const, page })),
    ...(status.data ?? []).map((page) => ({ kind: "status" as const, page })),
  ].filter((i) => inScope(i.page.inbox_id))
  return {
    items,
    isPending: queries.some((q) => q.isPending),
    error: queries.find((q) => q.error)?.error,
    refetch: () => queries.forEach((q) => void q.refetch()),
  }
}
