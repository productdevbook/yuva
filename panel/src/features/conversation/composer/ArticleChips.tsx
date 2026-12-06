import { useLingui } from "@lingui/react/macro"

import { RemovableChip } from "@/components/RemovableChip"
import type { Fields } from "@/features/conversation/composer/fields"

type Articles = Fields["articles"]

export function ArticleChips({ articles, onChange }: { articles: Articles; onChange: (next: Articles) => void }) {
  const { t } = useLingui()
  return articles.map(({ id, title }) => (
    <RemovableChip key={id} label={t`Remove ${title}`} onRemove={() => onChange(articles.filter((x) => x.id !== id))}>
      {title}
    </RemovableChip>
  ))
}
