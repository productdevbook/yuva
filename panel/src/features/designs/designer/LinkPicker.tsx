import { Trans, useLingui } from "@lingui/react/macro"
import type { Editor } from "@tiptap/core"
import { LinkIcon } from "lucide-react"
import { useState } from "react"

import { PopoverButton } from "@/components/PopoverButton"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { validUrl } from "@/features/designs/doc"

export function LinkPicker({ editor, disabled }: { editor: Editor | null; disabled: boolean }) {
  const { t } = useLingui()
  const [open, setOpen] = useState(false)
  const [href, setHref] = useState("")
  const wrong = href !== "" && !validUrl(href)
  const link = () => editor!.chain().focus().extendMarkRange("link")
  const unlink = () => {
    link().unsetLink().run()
    setOpen(false)
  }
  return (
    <PopoverButton
      open={open}
      onOpenChange={(next) => {
        if (next) setHref(String(editor?.getAttributes("link").href ?? ""))
        setOpen(next)
      }}
      align="start"
      className="w-80"
      button={
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t`Link`}
          title={t`Link`}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
        >
          <LinkIcon />
        </Button>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (!href) return unlink()
          link().setLink({ href: href.trim() }).run()
          setOpen(false)
        }}
      >
        <Field data-invalid={wrong || undefined}>
          <FieldLabel htmlFor="link-href">
            <Trans>Link address</Trans>
          </FieldLabel>
          <Input
            id="link-href"
            autoFocus
            value={href}
            placeholder="https://"
            aria-invalid={wrong || undefined}
            onChange={(e) => setHref(e.target.value)}
          />
          {wrong && (
            <FieldError>
              <Trans>Links start with https://, http://, mailto: or tel:.</Trans>
            </FieldError>
          )}
        </Field>
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={wrong}>
            <Trans>Apply</Trans>
          </Button>
          {editor?.isActive("link") && (
            <Button type="button" variant="outline" size="sm" onClick={unlink}>
              <Trans>Remove link</Trans>
            </Button>
          )}
        </div>
      </form>
    </PopoverButton>
  )
}
