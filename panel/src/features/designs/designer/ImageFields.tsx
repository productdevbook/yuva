import { Trans, useLingui } from "@lingui/react/macro"
import { ImageIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { useDesigner } from "@/features/designs/designer/context"
import { SliderField, SwitchField, UrlField } from "@/features/designs/designer/controls"
import type { BlockOf } from "@/features/designs/doc"

export function ImageFields({ block }: { block: BlockOf<"image"> }) {
  const { t } = useLingui()
  const { images, doc, update, openLibrary } = useDesigner()
  const image = block.image_id ? images.get(block.image_id) : undefined
  const max = Math.min(720, doc.theme.width)
  const missing = !block.decorative && !block.alt?.trim()
  return (
    <>
      {image && <img src={image.url} alt="" className="max-h-36 w-full rounded-md object-contain" />}
      <Button variant="outline" onClick={() => openLibrary(block.id)}>
        <ImageIcon data-icon="inline-start" />
        {image ? <Trans>Replace</Trans> : <Trans>Choose an image</Trans>}
      </Button>
      <Field data-invalid={missing || undefined} data-disabled={block.decorative || undefined}>
        <FieldLabel htmlFor={`alt-${block.id}`}>
          <Trans>Description for screen readers</Trans>
        </FieldLabel>
        <Textarea
          id={`alt-${block.id}`}
          rows={2}
          maxLength={300}
          value={block.alt ?? ""}
          disabled={block.decorative}
          aria-invalid={missing || undefined}
          onChange={(e) => update(block.id, { alt: e.target.value }, "alt")}
        />
        {missing ? (
          <FieldError>
            <Trans>Describe the image, or mark it as decorative.</Trans>
          </FieldError>
        ) : (
          <FieldDescription>
            <Trans>Also shown when a mail app blocks images.</Trans>
          </FieldDescription>
        )}
      </Field>
      <SwitchField
        label={<Trans>Decorative</Trans>}
        hint={<Trans>It adds nothing to the message, so screen readers skip it.</Trans>}
        checked={!!block.decorative}
        onChange={(v) => update(block.id, { decorative: v || undefined })}
      />
      <SwitchField
        label={<Trans>Full width</Trans>}
        checked={block.width === undefined}
        onChange={(v) => update(block.id, { width: v ? undefined : Math.min(max, image?.width ?? 300, 300) })}
      />
      {block.width !== undefined && (
        <SliderField
          label={t`Width`}
          value={block.width}
          min={16}
          max={max}
          onChange={(width) => update(block.id, { width }, "width")}
        />
      )}
      <UrlField
        label={<Trans>Link</Trans>}
        value={block.link}
        onChange={(link) => update(block.id, { link }, "link")}
      />
      <SwitchField
        label={<Trans>Light plate in dark mode</Trans>}
        hint={<Trans>For dark logos on a transparent background.</Trans>}
        checked={!!block.plate}
        onChange={(v) => update(block.id, { plate: v || undefined })}
      />
    </>
  )
}
