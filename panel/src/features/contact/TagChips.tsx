import type { ContactTag } from "@/lib/api"
import { useContactTags } from "@/lib/workspace"

export function TagChip({ tag }: { tag: ContactTag }) {
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border px-2 text-xs leading-5 font-medium">
      <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: tag.color }} />
      <span className="truncate" dir="auto" title={tag.name}>
        {tag.name}
      </span>
    </span>
  )
}

export function TagChips({ ids }: { ids: string[] }) {
  const tags = useContactTags(ids.length > 0).data ?? []
  return tags.filter((x) => ids.includes(x.id)).map((x) => <TagChip key={x.id} tag={x} />)
}
