export function formatWhen(at: Date | string, locale: string, now = new Date()) {
  const d = typeof at === "string" ? new Date(at) : at
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: d.getFullYear() === now.getFullYear() ? undefined : "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d)
}
