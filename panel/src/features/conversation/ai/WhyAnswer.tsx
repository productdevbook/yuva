import { Trans, useLingui } from "@lingui/react/macro"
import { ThumbsDownIcon } from "lucide-react"
import { Link } from "@hamur/adapter-react"

import { KeyValues } from "@/components/SettingsBlocks"
import { Button } from "@/components/ui/button"
import { useCurrent } from "@/features/conversation/current"
import { useHelpArticle } from "@/features/help/articleQueries"
import { articleLink, useHelpCenters } from "@/features/help/centerQueries"
import { useAiDocument } from "@/features/settings/ai/queries"
import { textLink, useMoney } from "@/features/settings/ai/text"
import type { AiRun } from "@/lib/api"
import { SHORTCUTS } from "@/lib/shortcuts"

function Source({ s }: { s: AiRun["sources"][number] }) {
  const { c } = useCurrent()
  const center = useHelpCenters(!!s.title && !!s.article_id).data?.find((x) => x.inbox_id === c.inbox_id)
  const article = useHelpArticle(s.title ? (center?.id ?? "") : "", s.article_id ?? "").data
  const document = useAiDocument(s.document_id ?? "", !!s.title && !!s.document_id).data
  if (!s.title)
    return (
      <span className="text-muted-foreground">
        <Trans>No longer available</Trans>
      </span>
    )
  const to = document ? textLink(document.inbox_id, document.id) : article && articleLink(article.center_id, article.id)
  if (!to) return s.title
  return (
    <Link to={to} className="font-medium text-primary hover:underline">
      {s.title}
    </Link>
  )
}

function Sources({ run }: { run: AiRun }) {
  if (run.sources.length === 0) return "–"
  return (
    <ul className="flex flex-col gap-0.5">
      {run.sources.map((s, n) => (
        <li key={n} dir="auto">
          <Source s={s} />
        </li>
      ))}
    </ul>
  )
}

export default function WhyAnswer({ run }: { run: AiRun }) {
  const { t, i18n } = useLingui()
  const { ai } = useCurrent()
  const { exact } = useMoney()
  const wrong = run.verdict === "wrong"
  const rows: [React.ReactNode, React.ReactNode][] = [
    [t`Sources`, <Sources key="sources" run={run} />],
    [t`Model`, run.model ?? "–"],
    [t`Prompt version`, i18n.number(run.prompt_version)],
  ]
  if (run.cost_usd !== undefined) rows.push([t`Cost`, exact(run.cost_usd)])
  return (
    <div className="flex w-full flex-col items-start gap-3 rounded-lg border bg-background p-3 text-sm">
      <KeyValues rows={rows} />
      <div className="flex flex-wrap gap-2">
        <Button
          variant={wrong ? "destructive" : "outline"}
          size="sm"
          aria-pressed={wrong}
          title={`${t`Wrong answer`} (${SHORTCUTS.wrongAnswer})`}
          onClick={() => ai.toggleWrong(run)}
        >
          <ThumbsDownIcon data-icon="inline-start" />
          <Trans>Wrong answer</Trans>
        </Button>
        {ai.canSave(run) && (
          <Button
            variant="outline"
            size="sm"
            title={`${t`Save question`} (${SHORTCUTS.saveQuestion})`}
            onClick={() => ai.setSaving(run)}
          >
            <Trans>Save question</Trans>
          </Button>
        )}
      </div>
    </div>
  )
}
