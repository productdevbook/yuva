import { useLingui } from "@lingui/react/macro"
import { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"

import type { ThreadContext } from "@/features/conversation/messages/context"
import { PrintedConversation } from "@/features/conversation/print/PrintedConversation"
import { useLatest } from "@/hooks/use-latest"
import type { Message } from "@/lib/api"
import { addFonts } from "@/lib/emailFrame"

const IMAGES_WAIT = 10_000

const STYLE = `@page{margin:16mm}
:root{color-scheme:light}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html,body{margin:0;padding:0;background:#fff}
body{font-family:"Inter Variable",ui-sans-serif,system-ui,sans-serif;font-size:10.5pt;line-height:1.5;color:#111;overflow-wrap:anywhere}
p,h1,h2,ul,dl,dd{margin:0}
h1{font-size:17pt;line-height:1.25;font-weight:600}
h2{font-size:10.5pt;font-weight:600}
header{display:grid;gap:4pt;padding-bottom:12pt}
article{border-top:1px solid #bbb;padding:12pt 0}
.head{display:flex;flex-wrap:wrap;gap:0 8pt;align-items:baseline;break-after:avoid}
.head time{margin-inline-start:auto}
.quiet{color:#555;font-size:9pt}
.facts{break-after:avoid}
.body{padding-top:8pt}
.text{white-space:pre-wrap}
.files{padding:8pt 0 0;list-style:none}`

function frameDocument(remote: boolean) {
  const images = remote ? "data: https: http:" : `data: ${window.location.origin}/v1/attachments/`
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src ${images}; font-src data:">
<style>${STYLE}</style></head><body><main id="p"></main></body></html>`
}

function nameDocument(doc: Document, title: string, locale: string) {
  doc.title = title
  doc.documentElement.lang = locale
  doc.documentElement.dir = document.documentElement.dir
  return doc.getElementById("p")
}

function settled(win: Window & typeof globalThis, root: HTMLElement) {
  const images = [...root.querySelectorAll("[data-mail]")].flatMap((el) => [
    ...(el.shadowRoot?.querySelectorAll("img") ?? []),
  ])
  const loads = images
    .filter((img) => !img.complete)
    .map(
      (img) =>
        new Promise<void>((resolve) => {
          img.addEventListener("load", () => resolve(), { once: true })
          img.addEventListener("error", () => resolve(), { once: true })
        })
    )
  const late = new Promise<void>((resolve) => setTimeout(resolve, IMAGES_WAIT))
  return Promise.race([Promise.all([...loads, addFonts(win, win.document)]), late])
}

export function PrintSheet({
  title,
  ctx,
  items,
  onDone,
}: {
  title: string
  ctx: ThreadContext
  items: Message[]
  onDone: () => void
}) {
  const { i18n } = useLingui()
  const frame = useRef<HTMLIFrameElement>(null)
  const [root, setRoot] = useState<HTMLElement | null>(null)
  const [srcDoc] = useState(() => frameDocument(items.some((m) => !!m.signature_html || ctx.imagesShown.has(m.id))))
  const done = useLatest(onDone)

  useEffect(() => {
    const win = frame.current?.contentWindow as (Window & typeof globalThis) | null | undefined
    if (!root || !win) return
    let open = true
    const close = () => setTimeout(() => open && done.current())
    win.addEventListener("afterprint", close)
    void settled(win, root).then(() => {
      if (!open) return
      win.focus()
      win.print()
    })
    return () => {
      open = false
      win.removeEventListener("afterprint", close)
    }
  }, [root, done])

  const start = () => {
    const doc = frame.current?.contentDocument
    if (doc) setRoot(nameDocument(doc, title, i18n.locale))
  }

  return (
    <>
      <iframe
        ref={frame}
        title={title}
        srcDoc={srcDoc}
        sandbox="allow-same-origin allow-modals"
        referrerPolicy="no-referrer"
        aria-hidden
        tabIndex={-1}
        onLoad={start}
        className="pointer-events-none absolute size-px border-0 opacity-0"
      />
      {root && createPortal(<PrintedConversation title={title} ctx={ctx} items={items} />, root)}
    </>
  )
}
