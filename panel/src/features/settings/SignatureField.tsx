import { Trans } from "@lingui/react/macro"
import { ImageIcon } from "lucide-react"
import { useRef } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useUploadImage } from "@/features/designs/designQueries"
import { FieldRow } from "@/features/settings/inputs"

const NAME = "{{member.name}}"
const TITLE = "{{member.title}}"

export function SignatureField({
  id,
  label,
  value,
  disabled,
  placeholder,
  onChange,
}: {
  id: string
  label: React.ReactNode
  value: string
  disabled?: boolean
  placeholder?: string
  onChange: (value: string) => void
}) {
  const area = useRef<HTMLTextAreaElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const upload = useUploadImage()
  const insert = (f: File) =>
    upload.mutate(f, {
      onSuccess: (image) => {
        const el = area.current
        const start = el?.selectionStart ?? value.length
        onChange(`${value.slice(0, start)}![](${image.url})${value.slice(el?.selectionEnd ?? start)}`)
        el?.focus()
      },
    })
  return (
    <FieldRow
      id={id}
      label={label}
      hint={
        <Trans>
          Markdown. {NAME} and {TITLE} are replaced with the author's name and title.
        </Trans>
      }
    >
      <Textarea
        ref={area}
        id={id}
        rows={5}
        maxLength={4000}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      <input
        ref={file}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/gif"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ""
          if (f) insert(f)
        }}
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-auto! self-start"
        disabled={disabled || upload.isPending}
        onClick={() => file.current?.click()}
      >
        <ImageIcon data-icon="inline-start" />
        <Trans>Add image</Trans>
      </Button>
      <ErrorAlert error={upload.error} />
    </FieldRow>
  )
}
