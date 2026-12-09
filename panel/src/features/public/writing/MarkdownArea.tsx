import { useImperativeHandle, useRef } from "react"

import { Textarea } from "@/components/ui/textarea"
import { format, insertBlock, type Format } from "@/features/public/writing/markdown"
import { Toolbar } from "@/features/public/writing/Toolbar"

export type AreaHandle = { format: (kind: Format) => void; pickImage: () => void; focused: () => boolean }

const imageOf = (files: FileList) => [...files].find((f) => f.type.startsWith("image/"))

export function MarkdownArea({
  handle,
  title,
  value,
  readOnly,
  label,
  placeholder,
  uploading,
  upload,
  onChange,
  onError,
}: {
  handle: React.Ref<AreaHandle>
  title?: React.ReactNode
  value: string
  readOnly: boolean
  label: string
  placeholder: string
  uploading: boolean
  upload: (file: File) => Promise<{ markdown: string }>
  onChange: (body: string) => void
  onError: (err: unknown) => void
}) {
  const area = useRef<HTMLTextAreaElement>(null)
  const files = useRef<HTMLInputElement>(null)
  const apply = (kind: Format) => {
    if (area.current && !readOnly) format(area.current, kind)
  }
  const pickImage = () => files.current?.click()
  useImperativeHandle(handle, () => ({
    format: apply,
    pickImage,
    focused: () => document.activeElement === area.current,
  }))
  const add = async (file: File) => {
    if (readOnly) return
    try {
      const image = await upload(file)
      if (area.current) insertBlock(area.current, image.markdown)
    } catch (err) {
      onError(err)
    }
  }
  const take = (e: React.SyntheticEvent, list: FileList) => {
    const image = imageOf(list)
    if (!image) return
    e.preventDefault()
    void add(image)
  }
  return (
    <div className="flex min-w-0 flex-col">
      {!readOnly && (
        <div className="sticky top-12 z-[5] border-b bg-background px-3 py-1">
          <Toolbar onFormat={apply} onImage={pickImage} uploading={uploading} />
        </div>
      )}
      <input
        ref={files}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ""
          if (file) void add(file)
        }}
      />
      {title}
      <Textarea
        ref={area}
        value={value}
        readOnly={readOnly}
        aria-label={label}
        placeholder={placeholder}
        spellCheck
        dir="auto"
        className="min-h-[55svh] rounded-none border-0 px-4 py-4 text-[15px] leading-relaxed shadow-none focus-visible:ring-0 md:px-8"
        onChange={(e) => onChange(e.target.value)}
        onPaste={(e) => take(e, e.clipboardData.files)}
        onDrop={(e) => take(e, e.dataTransfer.files)}
      />
    </div>
  )
}
