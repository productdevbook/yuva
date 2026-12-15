import { MAX_FILES } from "@/features/conversation/composer/fields"
import { isPicture, pictureMark, withoutPicture } from "@/lib/mailBody"

export function takeFiles(now: File[], more: File[]) {
  const added = more.slice(0, MAX_FILES - now.length)
  const marks = added.flatMap((f, i) => (isPicture(f.type) ? [pictureMark(f.name, now.length + i)] : []))
  return { files: [...now, ...added], marks: marks.join("\n") }
}

export function dropFile<T extends { files: File[]; body: string }>({ files, body }: T, index: number) {
  return { files: files.filter((_, i) => i !== index), body: withoutPicture(body, index) }
}
