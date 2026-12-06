import { Trans, useLingui } from "@lingui/react/macro"
import { ImageIcon } from "lucide-react"
import { useState } from "react"

import { textOn } from "@/features/designs/colors"
import { BlockList } from "@/features/designs/designer/Canvas"
import { useDesigner } from "@/features/designs/designer/context"
import { alignOf, FONTS, HEADING, marginsOf, RICH } from "@/features/designs/designer/look"
import { RichEditor } from "@/features/designs/designer/RichEditor"
import { containerOf, type Block, type BlockOf } from "@/features/designs/doc"
import { useNetworkNames } from "@/features/designs/text"
import { textOf } from "@/features/designs/versions"
import { cn } from "@/lib/utils"

function BlockText({
  block,
  mode,
  label,
  placeholder,
}: {
  block: Block
  mode: "rich" | "inline" | "plain"
  label: string
  placeholder: string
}) {
  const d = useDesigner()
  return (
    <RichEditor
      mode={mode}
      owner={block.id}
      value={textOf(block)}
      onChange={(v) => d.setText(block.id, v)}
      placeholder={placeholder}
      label={label}
      readOnly={d.readOnly}
      keepMarks={!!d.locale}
    />
  )
}

function ImageBody({ block }: { block: BlockOf<"image"> }) {
  const d = useDesigner()
  const image = block.image_id ? d.images.get(block.image_id) : undefined
  const width = block.width ? `${block.width}px` : "100%"
  if (!image)
    return (
      <button
        type="button"
        className="flex w-full flex-col items-center gap-2 rounded-md border border-dashed border-current/30 px-4 py-10 font-sans text-sm opacity-60 hover:opacity-100"
        style={{ maxWidth: width, ...marginsOf(block) }}
        onClick={(e) => {
          e.stopPropagation()
          d.select(block.id)
          if (!d.locked) d.openLibrary(block.id)
        }}
      >
        <ImageIcon className="size-6" />
        {block.image_id ? <Trans>Loading the image…</Trans> : <Trans>Choose an image</Trans>}
      </button>
    )
  return (
    <img
      src={image.url}
      alt={block.decorative ? "" : (block.alt ?? "")}
      className="block h-auto max-w-full"
      style={{ width, borderRadius: d.doc.theme.radius ?? 0, ...marginsOf(block) }}
      onDoubleClick={() => !d.locked && d.openLibrary(block.id)}
      draggable={false}
    />
  )
}

function ButtonBody({ block }: { block: BlockOf<"button"> }) {
  const { t } = useLingui()
  const d = useDesigner()
  const background = block.color ?? d.colors.accent
  return (
    <div style={{ textAlign: alignOf(block) }}>
      <span
        className={cn("font-semibold", block.full_width ? "block text-center" : "inline-block")}
        style={{
          background,
          color: textOn(background, block.text_color),
          borderRadius: d.doc.theme.radius ?? 0,
          padding: "12px 24px",
          fontSize: 16,
          lineHeight: "20px",
        }}
      >
        <BlockText block={block} mode="plain" label={t`Button text`} placeholder={t`Button text`} />
      </span>
    </div>
  )
}

function SocialIcon({ network, light }: { network: string; light: boolean }) {
  const [failed, setFailed] = useState(false)
  if (failed) return <span className="font-sans text-xs uppercase">{network.slice(0, 2)}</span>
  return (
    <img
      src={`/i/s/${network}-${light ? "light" : "dark"}.png`}
      alt=""
      className="size-6"
      onError={() => setFailed(true)}
      draggable={false}
    />
  )
}

function SocialBody({ block }: { block: BlockOf<"social"> }) {
  const { colors } = useDesigner()
  const names = useNetworkNames()
  return (
    <div className="flex flex-wrap items-center gap-3" style={{ justifyContent: alignOf(block) }}>
      {block.items.map((item, i) =>
        block.style === "text" ? (
          <span key={i} className="underline underline-offset-2" style={{ color: colors.link, fontSize: 14 }}>
            {names[item.network]}
          </span>
        ) : (
          <SocialIcon key={i} network={item.network} light={block.color === "light"} />
        )
      )}
    </div>
  )
}

export function BlockBody({ block }: { block: Block }) {
  const { t } = useLingui()
  const { doc, colors, selected } = useDesigner()
  const textAlign = alignOf(block)
  switch (block.type) {
    case "section":
      return <BlockList container={containerOf("section", block.id)} blocks={block.blocks as Block[]} nested />
    case "columns":
      return (
        <div className="flex" style={{ gap: block.gap ?? 16 }}>
          {block.columns.map((col, i) => (
            <div key={i} className="min-w-0" style={{ flex: `${col.width} 1 0%` }}>
              <BlockList container={containerOf("column", block.id, i)} blocks={col.blocks as Block[]} nested />
            </div>
          ))}
        </div>
      )
    case "heading": {
      const Tag = `h${block.level}` as const
      return (
        <Tag
          className={cn("font-bold", RICH)}
          style={{
            ...HEADING[block.level],
            fontFamily: FONTS[doc.theme.heading_font ?? doc.theme.font],
            color: block.color,
            textAlign,
          }}
        >
          <BlockText block={block} mode="inline" label={t`Heading`} placeholder={t`Write a heading`} />
        </Tag>
      )
    }
    case "text":
      return (
        <div className={RICH} style={{ fontSize: block.size ?? 16, lineHeight: 1.6, color: block.color, textAlign }}>
          <BlockText block={block} mode="rich" label={t`Text`} placeholder={t`Write something`} />
        </div>
      )
    case "footer":
      return (
        <div className={RICH} style={{ fontSize: 13, lineHeight: 1.6, color: colors.muted, textAlign }}>
          <BlockText
            block={block}
            mode="rich"
            label={t`Footer text`}
            placeholder={t`Add your own lines above the required footer`}
          />
        </div>
      )
    case "image":
      return <ImageBody block={block} />
    case "button":
      return <ButtonBody block={block} />
    case "divider":
      return (
        <div
          style={{
            borderTop: `${block.thickness ?? 1}px solid ${block.color ?? colors.border}`,
            width: `${block.width ?? 100}%`,
            ...marginsOf(block),
          }}
        />
      )
    case "spacer":
      return (
        <div className="grid place-items-center font-sans text-xs opacity-60" style={{ height: block.height }}>
          {selected === block.id && `${block.height}px`}
        </div>
      )
    case "social":
      return <SocialBody block={block} />
    case "message":
      return (
        <p
          className="rounded-lg border-2 border-dashed px-4 py-6 text-center"
          style={{ borderColor: colors.border, color: colors.muted, fontSize: 15 }}
        >
          <Trans>The message you write appears here</Trans>
        </p>
      )
  }
}
