import { useLingui } from "@lingui/react/macro"

import { ApiError } from "@/lib/api"
import { useErrorText } from "@/lib/errors"

export function useImageErrorText() {
  const { t } = useLingui()
  const base = useErrorText()
  return (err: unknown) => {
    if (!(err instanceof ApiError)) return base(err)
    switch (err.code) {
      case "image_type":
        return t`This file type is not allowed. Use PNG, JPEG, GIF or WebP; SVG files can carry scripts, so they are refused.`
      case "image_too_large":
        return t`This image is too large. Use one under 40 megapixels and 8,000 pixels on a side, and at most 4,000 pixels tall once it is 1,200 wide.`
      case "gif_too_wide":
        return t`Animated GIFs can be at most 1,200 pixels wide.`
      case "image_quota":
        return t`The workspace’s images take all the room this server allows. Delete images you no longer use.`
      default:
        return err.status === 413 ? t`Images can be at most 10 MB.` : base(err)
    }
  }
}
