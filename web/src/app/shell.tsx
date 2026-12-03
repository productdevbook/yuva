import { createContext, useContext } from "react"

type Shell = {
  openPalette: () => void
  openShortcuts: () => void
}

export const ShellContext = createContext<Shell>({ openPalette: () => {}, openShortcuts: () => {} })

export function useShell() {
  return useContext(ShellContext)
}

export function inboxRoot(apart: boolean) {
  return apart ? "/conversations" : "/"
}

export function isInboxRoot(pathname: string, apart: boolean) {
  return pathname === "/conversations" || (!apart && pathname === "/")
}

export function isChats(pathname: string, apart: boolean) {
  return isInboxRoot(pathname, apart) || pathname.startsWith("/conversations/")
}

export type Section =
  | "conversations"
  | "mail"
  | "mentions"
  | "feedback"
  | "assistants"
  | "contacts"
  | "team"
  | "reports"
  | "docs"
  | "broadcasts"
  | "status"
  | "knowledge"
  | "board"
  | "updates"
  | "analytics"
  | "settings"

const routed = [
  "mail",
  "mentions",
  "assistants",
  "feedback",
  "contacts",
  "team",
  "reports",
  "docs",
  "broadcasts",
  "status",
  "knowledge",
  "board",
  "updates",
  "analytics",
  "settings",
] as const

export function sectionOf(pathname: string, view: Section, apart: boolean): Section {
  // The server answers /status/{slug} with the public page, so the panel keeps a status page under /status-pages.
  if (pathname.startsWith("/status-pages/") || pathname.startsWith("/incidents") || pathname.startsWith("/monitors"))
    return "status"
  const routedSection = routed.find((s) => pathname === `/${s}` || pathname.startsWith(`/${s}/`))
  if (routedSection) return routedSection
  return isInboxRoot(pathname, apart) && (view === "mentions" || view === "assistants") ? "conversations" : view
}

const fullPage: Section[] = ["team", "reports", "docs", "broadcasts", "status", "updates", "analytics", "settings"]

export function isFullPage(section: Section) {
  return fullPage.includes(section)
}

export function isSettingsPath(pathname: string) {
  return pathname === "/settings" || pathname.startsWith("/settings/") || pathname.startsWith("/migrations/")
}

let outside = ""

export function rememberOutside(path: string) {
  outside = path
}

export function lastOutside() {
  return outside
}
