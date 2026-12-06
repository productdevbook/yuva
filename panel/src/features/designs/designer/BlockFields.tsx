import { Trans, useLingui } from "@lingui/react/macro"

import { Choices } from "@/components/Choices"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { ColorField } from "@/features/designs/designer/ColorField"
import { useDesigner } from "@/features/designs/designer/context"
import { NumberField, Part, SliderField, SwitchField, UrlField } from "@/features/designs/designer/controls"
import { ImageFields } from "@/features/designs/designer/ImageFields"
import { SocialFields } from "@/features/designs/designer/SocialFields"
import { setColumnCount, type Block, type BlockOf } from "@/features/designs/doc"
import { useBlockNames } from "@/features/designs/text"

const WIDTHS: number[][] = [
  [50, 50],
  [33, 67],
  [67, 33],
  [33, 34, 33],
  [25, 50, 25],
]

function ColumnsFields({ block }: { block: BlockOf<"columns"> }) {
  const { t } = useLingui()
  const { setDoc, update } = useDesigner()
  const widths = block.columns.map((c) => c.width)
  const sum = widths.reduce((s, w) => s + w, 0)
  const setWidths = (next: number[], key?: string) =>
    update(block.id, { columns: block.columns.map((c, i) => ({ ...c, width: next[i] })) }, key)
  return (
    <>
      <Field>
        <FieldLabel>
          <Trans>Number of columns</Trans>
        </FieldLabel>
        <Choices
          size="sm"
          label={t`Number of columns`}
          value={widths.length === 3 ? "3" : "2"}
          options={[
            ["2", t`Two`],
            ["3", t`Three`],
          ]}
          onChange={(v) => setDoc((d) => setColumnCount(d, block.id, v === "3" ? 3 : 2))}
        />
      </Field>
      <Field data-invalid={sum !== 100 || undefined}>
        <FieldLabel>
          <Trans>Widths in percent</Trans>
        </FieldLabel>
        <div className="flex flex-wrap gap-1">
          {WIDTHS.filter((w) => w.length === widths.length).map((w) => (
            <Button
              key={w.join()}
              variant={w.join() === widths.join() ? "secondary" : "outline"}
              size="sm"
              className="w-auto!"
              onClick={() => setWidths(w)}
            >
              {w.join("/")}
            </Button>
          ))}
        </div>
        <div className="flex gap-2">
          {widths.map((w, i) => {
            const n = i + 1
            return (
              <NumberField
                key={i}
                label={t`Column ${n}`}
                value={w}
                min={10}
                max={90}
                onChange={(v) =>
                  setWidths(
                    widths.map((x, j) => (j === i ? v : x)),
                    `width${i}`
                  )
                }
              />
            )
          })}
        </div>
        {sum !== 100 && (
          <FieldError>
            <Trans>The widths add up to {sum}, not 100.</Trans>
          </FieldError>
        )}
      </Field>
      <SliderField
        label={t`Space between`}
        value={block.gap ?? 16}
        min={0}
        max={32}
        onChange={(gap) => update(block.id, { gap }, "gap")}
      />
      <SwitchField
        label={<Trans>Stack on phones</Trans>}
        hint={<Trans>One under the other on narrow screens.</Trans>}
        checked={block.stack ?? true}
        onChange={(stack) => update(block.id, { stack })}
      />
    </>
  )
}

function TextColor({ block }: { block: BlockOf<"heading" | "text"> }) {
  const { doc, update } = useDesigner()
  return (
    <ColorField
      label={<Trans>Colour</Trans>}
      value={block.color}
      fallback={doc.theme.colors.text}
      clearable
      on={block.background ?? doc.theme.colors.card}
      onChange={(color) => update(block.id, { color }, "color")}
    />
  )
}

function Fields({ block }: { block: Block }) {
  const { t } = useLingui()
  const { doc, update } = useDesigner()
  const { theme } = doc
  switch (block.type) {
    case "section":
      return (
        <SliderField
          label={t`Corner radius`}
          value={block.border_radius ?? theme.radius ?? 0}
          min={0}
          max={24}
          onChange={(v) => update(block.id, { border_radius: v }, "radius")}
        />
      )
    case "columns":
      return <ColumnsFields block={block} />
    case "heading":
      return (
        <>
          <Field>
            <FieldLabel>
              <Trans>Size</Trans>
            </FieldLabel>
            <Choices
              size="sm"
              label={t`Size`}
              value={String(block.level)}
              options={[
                ["1", t`Large`],
                ["2", t`Medium`],
                ["3", t`Small`],
              ]}
              onChange={(v) => update(block.id, { level: Number(v) as 1 | 2 | 3 })}
            />
          </Field>
          <TextColor block={block} />
        </>
      )
    case "text":
      return (
        <>
          <SliderField
            label={t`Text size`}
            value={block.size ?? 16}
            min={12}
            max={22}
            onChange={(size) => update(block.id, { size }, "size")}
          />
          <TextColor block={block} />
        </>
      )
    case "image":
      return <ImageFields block={block} />
    case "button":
      return (
        <>
          <UrlField
            label={<Trans>Link</Trans>}
            value={block.url}
            required
            onChange={(url) => url && update(block.id, { url }, "url")}
          />
          <ColorField
            label={<Trans>Button colour</Trans>}
            value={block.color}
            fallback={theme.colors.accent}
            clearable
            onChange={(color) => update(block.id, { color }, "color")}
          />
          <ColorField
            label={<Trans>Text colour</Trans>}
            value={block.text_color}
            fallback="#ffffff"
            clearable
            on={block.color ?? theme.colors.accent}
            onChange={(v) => update(block.id, { text_color: v }, "text_color")}
          />
          <SwitchField
            label={<Trans>Full width</Trans>}
            checked={!!block.full_width}
            onChange={(v) => update(block.id, { full_width: v || undefined })}
          />
        </>
      )
    case "divider":
      return (
        <>
          <ColorField
            label={<Trans>Colour</Trans>}
            value={block.color}
            fallback={theme.colors.border}
            clearable
            onChange={(color) => update(block.id, { color }, "color")}
          />
          <SliderField
            label={t`Thickness`}
            value={block.thickness ?? 1}
            min={1}
            max={4}
            onChange={(thickness) => update(block.id, { thickness }, "thickness")}
          />
          <SliderField
            label={t`Width`}
            value={block.width ?? 100}
            min={10}
            max={100}
            unit="%"
            onChange={(width) => update(block.id, { width }, "width")}
          />
        </>
      )
    case "spacer":
      return (
        <SliderField
          label={t`Height`}
          value={block.height}
          min={4}
          max={96}
          step={4}
          onChange={(height) => update(block.id, { height }, "height")}
        />
      )
    case "social":
      return <SocialFields block={block} />
    case "footer":
      return (
        <p className="text-sm text-muted-foreground">
          <Trans>
            These lines go above the footer every mail gets: the inbox’s legal name and postal address, why the person
            gets the mail, and the unsubscribe and preference links. Set the sender’s details in the inbox settings.
          </Trans>
        </p>
      )
    case "message":
      return (
        <p className="text-sm text-muted-foreground">
          <Trans>
            The text a member writes goes here, followed by help article cards and the signature. One per design, never
            inside columns.
          </Trans>
        </p>
      )
  }
}

export function BlockFields({ block }: { block: Block }) {
  const names = useBlockNames()
  return (
    <Part title={names[block.type]}>
      <Fields block={block} />
    </Part>
  )
}
