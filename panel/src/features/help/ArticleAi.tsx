import { Trans, useLingui } from "@lingui/react/macro"

import { RadioCards } from "@/components/RadioCards"
import { Side } from "@/components/Side"
import type { useArticleMutations } from "@/features/help/articleQueries"
import { useInboxAi } from "@/features/settings/ai/queries"
import type { HelpArticle, HelpCenter } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"

type Use = HelpArticle["ai_use"]

export function ArticleAi({
  center,
  article,
  update,
}: {
  center: HelpCenter
  article: HelpArticle
  update: ReturnType<typeof useArticleMutations>["update"]
}) {
  const { t } = useLingui()
  const [confirm, dialog] = useConfirm()
  const agent = useInboxAi(center.inbox_id).data
  if (!agent?.set_up) return null
  const internal = article.visibility === "internal"
  const change = (ai_use: Use) => {
    if (ai_use === article.ai_use) return
    const run = () => update.mutate({ ai_use })
    if (ai_use !== "answers") return run()
    confirm({
      title: <Trans>Tell customers</Trans>,
      description: <Trans>Everyone who writes to you may be told what this article says.</Trans>,
      confirm: <Trans>Tell customers</Trans>,
      run,
    })
  }
  return (
    <Side title={<Trans>AI agent</Trans>}>
      <RadioCards<Use>
        id="article-ai"
        label={t`AI agent`}
        value={!internal && article.ai_use === "answers" ? "default" : article.ai_use}
        disabled={!center.can_publish || update.isPending}
        options={[
          {
            value: "default",
            title: <Trans>Use</Trans>,
            hint: internal ? (
              <Trans>Used only in drafts that a member reads first.</Trans>
            ) : (
              <Trans>Customers may be told what it says.</Trans>
            ),
          },
          {
            value: "never",
            title: <Trans>Do not use</Trans>,
            hint: <Trans>The agent does not know this article.</Trans>,
          },
          ...(internal
            ? [
                {
                  value: "answers" as const,
                  title: <Trans>Tell customers</Trans>,
                  hint: <Trans>Customers may be told what it says, without a link to it.</Trans>,
                },
              ]
            : []),
        ]}
        onChange={change}
      />
      {!center.can_publish && (
        <p className="text-muted-foreground">
          <Trans>Only members who may publish can change this.</Trans>
        </p>
      )}
      {dialog}
    </Side>
  )
}
