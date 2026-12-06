export function quoteOf(body: string) {
  const lines = body.trim().split("\n")
  const cut = lines.length > 8 ? [...lines.slice(0, 8), "…"] : lines
  return cut.map((l) => `> ${l}`).join("\n")
}
