export function firstLine(text: string) {
  const chars = [...(text.split("\n").find((l) => l.trim()) ?? "").trim()]
  return chars.length > 120 ? chars.slice(0, 120).join("").trim() + "…" : chars.join("")
}
