const SECOND_LEVEL = new Set(["com", "co", "org", "net", "edu", "gov", "ac", "gen", "biz", "info", "bel", "k12"])
const MAILBOX_PROVIDERS = new Set(
  "gmail googlemail outlook hotmail live msn yahoo ymail icloud me mac aol proton protonmail pm yandex gmx mail fastmail zoho hey tutanota tuta".split(
    " "
  )
)

export function workspaceNameFromEmail(email: string) {
  const labels = (email.split("@")[1] ?? "").toLowerCase().split(".").filter(Boolean)
  labels.pop()
  if (labels.length > 1 && SECOND_LEVEL.has(labels.at(-1)!)) labels.pop()
  const name = labels.pop() ?? ""
  return !name || MAILBOX_PROVIDERS.has(name) ? "" : name.charAt(0).toUpperCase() + name.slice(1)
}
