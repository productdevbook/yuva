import { useImperativeHandle, useRef } from "react"

import { format, insertBlock, type Format } from "@/features/public/writing/markdown"
import { Toolbar } from "@/features/public/writing/Toolbar"

export type AreaHandle = { format: (kind: Format) => void; pickImage: () => void; focused: () => boolean }

const imageOf = (files: FileList) => [...files].find((f) => f.type.startsWith("image/"))

export function MarkdownArea({
  handle,
  title,
  value,
  readOnly,
  autoFocus,
  label,
  titleLabel,
  placeholder,
  titlePlaceholder,
  uploading,
  upload,
  onChange,
  onTitle,
  onError,
}: {
  handle: React.Ref<AreaHandle>
  title: string
  value: string
  readOnly: boolean
  autoFocus?: boolean
  label: string
  titleLabel: string
  placeholder: string
  titlePlaceholder: string
  uploading: boolean
  upload: (file: File) => Promise<{ markdown: string }>
  onChange: (body: string) => void
  onTitle: (title: string) => void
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
    <>
      {!readOnly && <Toolbar onFormat={apply} onImage={pickImage} uploading={uploading} />}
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
      <div className="y-cb">
        <input
          value={title}
          maxLength={200}
          readOnly={readOnly}
          autoFocus={autoFocus}
          aria-label={titleLabel}
          placeholder={titlePlaceholder}
          dir="auto"
          className="y-ttl"
          onChange={(e) => onTitle(e.target.value)}
        />
        <textarea
          ref={area}
          value={value}
          readOnly={readOnly}
          aria-label={label}
          placeholder={placeholder}
          spellCheck
          dir="auto"
          className="y-body y-mt16 block"
          onChange={(e) => onChange(e.target.value)}
          onPaste={(e) => take(e, e.clipboardData.files)}
          onDrop={(e) => take(e, e.dataTransfer.files)}
        />
      </div>
    </>
  )
}
