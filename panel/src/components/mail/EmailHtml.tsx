import { useLingui } from "@lingui/react/macro"
import { useEffect, useMemo, useRef, useState } from "react"

import { addFonts, prepare, readingStyle, type Look } from "@/lib/emailFrame"
import { heights, useDark } from "@/lib/emailParts"

function lookOf(dark: boolean): Look {
  const root = getComputedStyle(document.documentElement)
  const v = (name: string, fallback: string) => root.getPropertyValue(name).trim() || fallback
  return {
    dark,
    font: getComputedStyle(document.body).fontFamily || "ui-sans-serif, system-ui, sans-serif",
    size: "0.875rem",
    line: "1.625",
    fg: v("--foreground", dark ? "#fafafa" : "#0b0b0f"),
    muted: v("--muted-foreground", dark ? "#a1a1aa" : "#3f3f46"),
    border: v("--border", dark ? "#232327" : "#e4e4e7"),
    link: v("--foreground", dark ? "#fafafa" : "#0b0b0f"),
    code: v("--muted", dark ? "#1c1c21" : "#f1f1f3"),
    card: v("--card", dark ? "#131316" : "#ffffff"),
  }
}

function originalStyle(l: Look, darkened: boolean) {
  return `:root{color-scheme:${darkened ? "dark" : "light"}}
html{margin:0;padding:0;background:${darkened ? l.card : "#fff"};overflow-x:auto;overflow-y:hidden}
body{margin:0;padding:0;font-family:${l.font};font-size:14px;line-height:1.5;color:${darkened ? l.fg : "#171717"};overflow-wrap:anywhere}
${darkened ? `a{color:${l.link}}` : ""}
#y{display:flow-root;box-sizing:border-box;padding:12px;transform-origin:0 0}
img{height:auto}
td,th{overflow-wrap:normal;word-break:normal}
img:not([src]),img[src^="cid:"]{display:none}`
}

function frameDocument(
  html: string,
  images: boolean,
  inline: ReadonlyMap<string, string>,
  style: string,
  page?: string
) {
  const own = `${window.location.origin}/v1/attachments/`
  const img = images ? "data: https: http:" : inline.size > 0 ? `data: ${own}` : "data:"
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src ${img}; font-src data:">
<base target="_blank">
<style>${style}</style></head><body><div id="y">${prepare(html, images, inline, page)}</div></body></html>`
}

const NO_INLINE: ReadonlyMap<string, string> = new Map()
const MIN_SCALE = 0.6

export function EmailHtml({
  html,
  images,
  inline = NO_INLINE,
  original = false,
  asSent = false,
  heightKey,
  initialHeight = 40,
}: {
  html: string
  images: boolean
  inline?: ReadonlyMap<string, string>
  original?: boolean
  asSent?: boolean
  heightKey?: string
  initialHeight?: number
}) {
  const { t } = useLingui()
  const frame = useRef<HTMLIFrameElement>(null)
  const [height, setHeight] = useState(() => (heightKey && heights.get(heightKey)) || initialHeight)
  const [edge, setEdge] = useState({ left: false, right: false })
  const dark = useDark()
  const darkened = original && dark && !asSent
  const look = useMemo(() => lookOf(dark), [dark])
  const style = useMemo(
    () => (original ? originalStyle(look, darkened) : readingStyle(look)),
    [look, original, darkened]
  )
  const srcDoc = useMemo(
    () => frameDocument(html, images, inline, style, darkened ? look.card : undefined),
    [html, images, inline, style, darkened, look]
  )

  useEffect(() => {
    const el = frame.current
    if (!el) return
    let ro: ResizeObserver | undefined
    let ready: { doc: Document; box: HTMLElement; win: Window } | undefined
    let raf = 0
    const measure = () => {
      if (!ready) return
      const root = ready.doc.scrollingElement ?? ready.doc.documentElement
      const max = original ? root.scrollWidth - root.clientWidth : 0
      const x = Math.abs(root.scrollLeft)
      const left = max > 1 && x > 1
      const right = max > 1 && x < max - 1
      setEdge((e) => (e.left === left && e.right === right ? e : { left, right }))
    }
    const refit = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        if (!ready) return
        fit(ready.doc, ready.box)
        measure()
      })
    }
    const outer = new ResizeObserver(refit)
    outer.observe(el)
    if (el.parentElement) outer.observe(el.parentElement)
    const fit = (doc: Document, box: HTMLElement) => {
      const root = doc.documentElement
      let scale = 1
      if (original) {
        const width = el.clientWidth || root.clientWidth
        box.style.transform = ""
        box.style.width = `${width}px`
        const natural = box.scrollWidth
        scale = natural > width ? Math.max(MIN_SCALE, width / natural) : 1
        box.style.width = scale < 1 ? `${width / scale}px` : ""
        box.style.transform = scale < 1 ? `scale(${scale})` : ""
      }
      const bar = original ? Math.max(0, (doc.defaultView?.innerHeight ?? 0) - root.clientHeight) : 0
      const h = Math.ceil(box.offsetHeight * scale) + bar
      if (heightKey) heights.set(heightKey, h)
      setHeight(h)
    }
    const start = () => {
      const doc = el.contentDocument
      const win = el.contentWindow as (Window & typeof globalThis) | null
      const box = doc?.getElementById("y")
      if (!doc || !win || !box || ready?.doc === doc) return
      ready?.win.removeEventListener("scroll", measure)
      ready = { doc, box, win }
      win.addEventListener("scroll", measure, { passive: true })
      void addFonts(win, doc)
      ro?.disconnect()
      ro = new win.ResizeObserver(refit)
      ro.observe(doc.documentElement)
      ro.observe(box)
      fit(doc, box)
      refit()
    }
    el.addEventListener("load", start)
    start()
    return () => {
      el.removeEventListener("load", start)
      ready?.win.removeEventListener("scroll", measure)
      cancelAnimationFrame(raf)
      outer.disconnect()
      ro?.disconnect()
    }
  }, [srcDoc, original, heightKey])

  const fade = darkened ? look.card : "#fff"
  return (
    <div className="relative">
      <iframe
        ref={frame}
        title={t`E-mail content`}
        srcDoc={srcDoc}
        sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
        referrerPolicy="no-referrer"
        className="block w-full border-0"
        style={{ height }}
        data-testid="email-html"
        data-view={original ? "original" : "reading"}
      />
      {edge.left && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-0 w-8"
          style={{
            background: `linear-gradient(to right, ${fade}, transparent)`,
            boxShadow: "inset 6px 0 6px -6px rgb(0 0 0 / 0.3)",
          }}
          data-testid="email-scroll-left"
        />
      )}
      {edge.right && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 w-8"
          style={{
            background: `linear-gradient(to left, ${fade}, transparent)`,
            boxShadow: "inset -6px 0 6px -6px rgb(0 0 0 / 0.3)",
          }}
          data-testid="email-scroll-right"
        />
      )}
    </div>
  )
}
