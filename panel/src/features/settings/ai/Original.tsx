import { useLingui } from "@lingui/react/macro"
import { useQuery } from "@tanstack/react-query"
import type { PDFDocumentProxy } from "pdfjs-dist"
import { useEffect, useRef, useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Spinner } from "@/components/ui/spinner"
import { openPdf } from "@/features/settings/ai/pdf"
import { api, unwrap, type AiDocument } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"

const A4 = Math.SQRT2
const SHARPEST = 3

function PdfPage({
  pdf,
  number,
  width,
  onRetry,
}: {
  pdf: PDFDocumentProxy
  number: number
  width: number
  onRetry: () => void
}) {
  const { t } = useLingui()
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [near, setNear] = useState(false)
  const [ratio, setRatio] = useState(A4)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!box.current) return
    const watch = new IntersectionObserver((entries) => setNear(entries.some((e) => e.isIntersecting)), {
      rootMargin: "800px",
    })
    watch.observe(box.current)
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    const el = canvas.current
    if (!near || !width || !el) return
    let stop = () => {}
    let gone = false
    const draw = async () => {
      const page = await pdf.getPage(number)
      if (gone) return
      const own = page.getViewport({ scale: 1 })
      setRatio(own.height / own.width)
      const scale = (width / own.width) * Math.min(Math.max(window.devicePixelRatio, 2), SHARPEST)
      const viewport = page.getViewport({ scale })
      el.width = Math.floor(viewport.width)
      el.height = Math.floor(viewport.height)
      const task = page.render({ canvas: el, viewport })
      stop = () => task.cancel()
      await task.promise
    }
    draw().then(
      () => !gone && setFailed(false),
      () => !gone && setFailed(true)
    )
    return () => {
      gone = true
      stop()
      el.width = 0
      el.height = 0
    }
  }, [pdf, number, width, near])
  return (
    <div ref={box} className="relative w-full bg-white shadow-xs" style={{ aspectRatio: `1 / ${ratio}` }}>
      <canvas ref={canvas} role="img" aria-label={t`Page ${number}`} className="size-full" />
      {failed && (
        <div className="absolute inset-0 bg-card p-3">
          <ErrorAlert error={t`Page ${number} could not be shown.`} onRetry={onRetry} />
        </div>
      )}
    </div>
  )
}

export function Original({ document: { id, filename, size_bytes } }: { document: AiDocument }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const file = useQuery({
    queryKey: keys.aiFile(ws, id, `${filename}:${size_bytes}`),
    queryFn: () =>
      unwrap(
        api.GET("/v1/ai/documents/{documentId}/file", {
          params: { path: { documentId: id } },
          parseAs: "arrayBuffer",
        })
      ),
    staleTime: Infinity,
    gcTime: 0,
  })
  const [opened, setOpened] = useState<{ from: ArrayBuffer; pdf?: PDFDocumentProxy }>()
  const [tries, setTries] = useState(0)
  const [width, setWidth] = useState(0)
  const pages = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const from = file.data
    if (!from) return
    let gone = false
    const task = openPdf(from)
    task.promise.then(
      (pdf) => !gone && setOpened({ from, pdf }),
      () => !gone && setOpened({ from })
    )
    return () => {
      gone = true
      void task.destroy()
    }
  }, [file.data, tries])
  useEffect(() => {
    const el = pages.current
    if (!el) return
    const watch = new ResizeObserver(() => setWidth(el.clientWidth))
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  const now = opened?.from === file.data ? opened : undefined
  const pdf = now?.pdf
  const failed = file.error ?? (now && !pdf && t`The original could not be shown. Download it instead.`)
  return (
    <div className="p-3">
      <div ref={pages} className="flex flex-col gap-3">
        <ErrorAlert error={failed} onRetry={file.error ? () => void file.refetch() : undefined} />
        {!failed && !pdf && <Spinner className="mx-auto my-8" />}
        {pdf &&
          Array.from({ length: pdf.numPages }, (_, i) => (
            <PdfPage key={i} pdf={pdf} number={i + 1} width={width} onRetry={() => setTries(tries + 1)} />
          ))}
      </div>
    </div>
  )
}
