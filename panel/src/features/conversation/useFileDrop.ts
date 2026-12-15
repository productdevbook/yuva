import { useState } from "react"

const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files")

export function useFileDrop(enabled: boolean, onFiles: (files: File[]) => void) {
  const [dragging, setDragging] = useState(false)
  if (!enabled) return { dragging: false, props: {} }
  return {
    dragging,
    props: {
      onDragEnter: (e: React.DragEvent) => {
        if (hasFiles(e)) setDragging(true)
      },
      onDragOver: (e: React.DragEvent) => {
        if (!hasFiles(e)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = "copy"
      },
      onDragLeave: (e: React.DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
      },
      onDropCapture: () => setDragging(false),
      onDrop: (e: React.DragEvent) => {
        if (e.defaultPrevented || !e.dataTransfer.files.length) return
        e.preventDefault()
        onFiles(Array.from(e.dataTransfer.files))
      },
    },
  }
}
