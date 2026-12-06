import { useLingui } from "@lingui/react/macro"
import { LifeBuoyIcon, XIcon } from "lucide-react"

import { formatBytes } from "@/components/common/text"
import { Button } from "@/components/ui/button"
import type { HelpPick } from "@/features/conversation/composer/ArticlePicker"
import { FileThumb } from "@/features/conversation/composer/FileThumb"

const list = "m-0 flex list-none flex-wrap gap-1.5 px-3 pb-2"
const item = "flex max-w-full items-center gap-1.5 rounded-md border py-0.5 ps-2 pe-0.5 text-caption"

function Drop({ name, onClick }: { name: string; onClick: () => void }) {
  const { t } = useLingui()
  return (
    <Button variant="faint" size="icon-xs" aria-label={t`Remove ${name}`} onClick={onClick}>
      <XIcon />
    </Button>
  )
}

export function AttachedFiles({ files, onChange }: { files: File[]; onChange: (files: File[]) => void }) {
  const { i18n } = useLingui()
  if (files.length === 0) return null
  return (
    <ul className={list}>
      {files.map((f, i) => (
        <li key={`${f.name}-${i}`} className={item}>
          <FileThumb file={f} />
          <span className="max-w-48 truncate">{f.name}</span>
          <span className="text-faint">{formatBytes(f.size, i18n.locale)}</span>
          <Drop name={f.name} onClick={() => onChange(files.filter((_, j) => j !== i))} />
        </li>
      ))}
    </ul>
  )
}

export function AttachedArticles({
  articles,
  onChange,
}: {
  articles: HelpPick[]
  onChange: (articles: HelpPick[]) => void
}) {
  if (articles.length === 0) return null
  return (
    <ul className={list} data-testid="composer-articles">
      {articles.map((a) => (
        <li key={a.id} className={item}>
          <LifeBuoyIcon className="size-3 shrink-0 text-faint" />
          <span className="max-w-56 truncate">{a.title}</span>
          <Drop name={a.title} onClick={() => onChange(articles.filter((x) => x.id !== a.id))} />
        </li>
      ))}
    </ul>
  )
}
