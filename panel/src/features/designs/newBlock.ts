import { newId, type Block, type BlockType } from "@/features/designs/doc"

type Defaults = {
  heading: string
  text: string
  button: string
  footer: string
  columnText: string
}

export function makeBlock(type: BlockType, d: Defaults): Block {
  const id = newId()
  const p = (s: string) => `<p>${s}</p>`
  switch (type) {
    case "section":
      return { id, type, blocks: [], padding: [24, 24, 24, 24] }
    case "columns":
      return {
        id,
        type,
        stack: true,
        gap: 16,
        columns: [
          { width: 50, blocks: [{ id: newId(), type: "text", html: p(d.columnText) }] },
          { width: 50, blocks: [{ id: newId(), type: "text", html: p(d.columnText) }] },
        ],
      }
    case "heading":
      return { id, type, level: 2, text: d.heading }
    case "text":
      return { id, type, html: p(d.text) }
    case "image":
      return { id, type, alt: "" }
    case "button":
      return { id, type, label: d.button, url: "https://example.com" }
    case "divider":
      return { id, type, thickness: 1 }
    case "spacer":
      return { id, type, height: 24 }
    case "social":
      return { id, type, items: [{ network: "website", url: "https://example.com" }], style: "icons", color: "dark" }
    case "footer":
      return { id, type, html: p(d.footer) }
    case "message":
      return { id, type }
  }
}
