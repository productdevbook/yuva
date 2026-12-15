import { useEffect, useMemo, useRef, useState } from "react"

import { MailHtml } from "@/components/mail/MailHtml"
import { attachmentUrl, type Attachment } from "@/lib/api"
import { picturesIn } from "@/lib/mailBody"
import { mailMarkdownHtml } from "@/lib/mailMarkdown"
import { useSession } from "@/lib/session"

const NO_FILES: Attachment[] = []

function usePictures(files: File[]) {
  const [urls, setUrls] = useState<ReadonlyMap<File, string>>(new Map())
  const asked = useRef(new WeakSet<File>())
  useEffect(() => {
    for (const file of files) {
      if (asked.current.has(file)) continue
      asked.current.add(file)
      const reader = new FileReader()
      reader.onload = () => setUrls((now) => new Map(now).set(file, String(reader.result)))
      reader.readAsDataURL(file)
    }
  }, [files])
  return urls
}

export function MailPreview({ body, files, kept = NO_FILES }: { body: string; files: File[]; kept?: Attachment[] }) {
  const { workspaceId } = useSession()
  const html = useMemo(
    () => mailMarkdownHtml(body, [...kept.map((a) => a.filename), ...files.map((f) => f.name)]),
    [body, files, kept]
  )
  const pictures = usePictures(
    useMemo(() => {
      const placed = new Set(picturesIn(html))
      return files.filter((_, i) => placed.has(kept.length + i))
    }, [files, html, kept.length])
  )
  const inline = useMemo(() => {
    const map = new Map(kept.map((a, i) => [String(i), attachmentUrl(a, workspaceId)]))
    files.forEach((f, i) => {
      const url = pictures.get(f)
      if (url) map.set(String(kept.length + i), url)
    })
    return map
  }, [kept, files, pictures, workspaceId])
  return <MailHtml html={html} images={false} inline={inline} />
}
