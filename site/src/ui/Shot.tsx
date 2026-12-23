import { clsx } from "clsx"
import { getImage } from "@hamur/image/react"
import type { ImageMeta } from "hamur"
import type { CSSProperties } from "react"

interface Props {
  light: ImageMeta
  dark?: ImageMeta
  alt: string
  widths: number[]
  sizes: string
  eager?: boolean
  lazy?: boolean
  className?: string
  crop?: { x: number; y: number; w: number; h: number }
  small?: { light: ImageMeta; dark: ImageMeta; widths: number[]; sizes: string }
}

const srcSet = (image: ImageMeta, widths: number[]) =>
  widths.map((width) => `${getImage(image, { width }).url} ${width}w`).join(", ")

export default function Shot({
  light,
  dark,
  alt,
  widths,
  sizes,
  eager = false,
  lazy = !eager,
  small,
  crop,
  className,
}: Props) {
  const narrow = "(max-width: 639px)"
  const sw = small ? small.widths[small.widths.length - 1]! : 0
  const sh = small ? Math.round((small.light.height / small.light.width) * sw) : 0
  const largest = widths[widths.length - 1]!
  const height = Math.round((light.height / light.width) * largest)
  const ratio = light.height / light.width
  const frame: CSSProperties | undefined = crop && {
    aspectRatio: ((crop.w * light.width) / (crop.h * light.height)).toFixed(4),
  }
  const shift: CSSProperties | undefined = crop && {
    width: `${(100 / crop.w).toFixed(3)}%`,
    maxWidth: "none",
    marginInlineStart: `${((-crop.x / crop.w) * 100).toFixed(3)}%`,
    marginTop: `${((-crop.y / crop.w) * ratio * 100).toFixed(3)}%`,
  }
  return (
    <>
      {[
        { dark: false, src: light, small: small?.light },
        ...(dark ? [{ dark: true, src: dark, small: small?.dark }] : []),
      ].map((v) => (
        <picture
          key={String(v.dark)}
          className={clsx(
            "block",
            className,
            crop && "overflow-hidden",
            dark && (v.dark ? "theme-dark-only" : "theme-light-only")
          )}
          style={frame}
        >
          {small && v.small && (
            <source
              media={narrow}
              srcSet={srcSet(v.small, small.widths)}
              sizes={small.sizes}
              width={sw}
              height={sh}
              type="image/webp"
            />
          )}
          <source srcSet={srcSet(v.src, widths)} sizes={sizes} type="image/webp" />
          <img
            className="block h-auto w-full"
            src={getImage(v.src).url}
            alt={alt}
            width={largest}
            height={height}
            loading={(eager || !lazy) && !v.dark ? "eager" : "lazy"}
            decoding={eager && !v.dark ? "sync" : "async"}
            fetchPriority={eager && !v.dark ? "high" : "auto"}
            style={shift}
          />
        </picture>
      ))}
    </>
  )
}
