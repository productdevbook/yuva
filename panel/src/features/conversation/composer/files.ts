import type { SavedFile } from "@/lib/api"
import { isPicture, pictureMark, withoutPicture, type MailFile } from "@/lib/mailBody"

export const MAX_FILES = 10

export function takeFiles(now: File[], more: File[], saved = 0) {
  const added = more.slice(0, Math.max(0, MAX_FILES - saved - now.length))
  const marks = added.flatMap((f, i) => (isPicture(f.type) ? [pictureMark(f.name, now.length + i)] : []))
  return { files: [...now, ...added], marks: marks.join("\n") }
}

export function takeSavedFiles(now: { files: File[]; savedFiles: SavedFile[] }, more: SavedFile[]) {
  const fresh = more.filter((f) => !now.savedFiles.some((x) => x.id === f.id))
  const added = fresh.slice(0, Math.max(0, MAX_FILES - now.files.length - now.savedFiles.length))
  return { savedFiles: [...now.savedFiles, ...added], leftOut: fresh.length - added.length }
}

export const savedMailFile = (f: SavedFile): MailFile => ({
  name: f.filename,
  type: f.content_type,
  size: f.size_bytes,
})

export function dropFile<T extends { files: File[]; body: string }>({ files, body }: T, index: number) {
  return { files: files.filter((_, i) => i !== index), body: withoutPicture(body, index) }
}
