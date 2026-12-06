import { useChangelogPreview } from "@/features/changelog/queries"
import { PagePreview } from "@/features/public/PagePreview"
import type { Changelog } from "@/lib/api"

export function ChangelogPreview({
  changelog,
  entry,
  locale,
  onClose,
}: {
  changelog: Changelog
  entry?: string
  locale?: string
  onClose: () => void
}) {
  return (
    <PagePreview
      name={changelog.name}
      published={changelog.published}
      query={useChangelogPreview(changelog.id, { entry, locale })}
      onClose={onClose}
    />
  )
}
