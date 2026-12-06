import { PaperclipIcon } from "lucide-react"
import { useCallback } from "react"

export function FileThumb({ file }: { file: File }) {
  const preview = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img) return
      const url = URL.createObjectURL(file)
      img.src = url
      return () => URL.revokeObjectURL(url)
    },
    [file]
  )
  if (!file.type.startsWith("image/") || file.type === "image/svg+xml")
    return <PaperclipIcon className="size-3 shrink-0 text-faint" />
  return <img ref={preview} alt="" className="size-6 shrink-0 rounded object-cover" />
}
