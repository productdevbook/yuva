import type { Block } from "@/features/designs/doc"
import type { EmailFont } from "@/lib/api"

export const FONTS: Record<EmailFont, string> = {
  system: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  humanist: '"Segoe UI", "Helvetica Neue", Arial, sans-serif',
  geometric: "Avenir, Montserrat, Futura, Arial, sans-serif",
  serif: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
}

export const HEADING = {
  1: { fontSize: 30, lineHeight: "38px" },
  2: { fontSize: 22, lineHeight: "30px" },
  3: { fontSize: 18, lineHeight: "26px" },
} as const

export const RICH =
  "[&_p+p]:mt-3 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:ps-6 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:ps-6 [&_a]:text-(--email-link) [&_a]:underline [&_a]:underline-offset-2 [&_code]:font-mono"

export function paddingOf(b: Block, nested: boolean): [number, number, number, number] {
  if (b.padding) return b.padding as [number, number, number, number]
  const x = nested ? 0 : 24
  switch (b.type) {
    case "section":
      return [24, 24, 24, 24]
    case "spacer":
      return [0, 0, 0, 0]
    case "heading":
      return [12, x, 4, x]
    case "text":
      return [4, x, 12, x]
    default:
      return [12, x, 12, x]
  }
}

export function alignOf(b: Block) {
  const a = b.align ?? (["image", "button", "social", "divider"].includes(b.type) ? "center" : "left")
  return a === "left" ? "start" : a === "right" ? "end" : "center"
}

export function marginsOf(b: Block) {
  const align = alignOf(b)
  return {
    marginInlineStart: align === "start" ? undefined : "auto",
    marginInlineEnd: align === "end" ? undefined : "auto",
  }
}
