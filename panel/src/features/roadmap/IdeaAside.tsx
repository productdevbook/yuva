import { Trans, useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { Facts } from "@/components/Facts"
import { IconButton } from "@/components/IconButton"
import { Button } from "@/components/ui/button"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item"
import { IssueDialog } from "@/features/linking/IssueDialog"
import { useStageChanges, useUnlinkIssue } from "@/features/roadmap/queries"
import type { Discussion } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { formatDateTime } from "@/lib/format"
import { usePageActions } from "@/lib/pageActions"
import { SHORTCUTS } from "@/lib/shortcuts"
import { memberName, useMemberMap } from "@/lib/workspace"

function Issues({ idea }: { idea: Discussion }) {
  const { t } = useLingui()
  const unlink = useUnlinkIssue(idea.id)
  const [adding, setAdding] = useState<"create" | "link">()
  const issues = idea.issues ?? []
  const create = t`Create an issue`
  const link = t`Link an issue`
  usePageActions({
    title: t`Issues`,
    actions: [
      { id: "issue-create", label: create, keys: SHORTCUTS.createIssue, run: () => setAdding("create") },
      { id: "issue-link", label: link, keys: SHORTCUTS.linkIssue, run: () => setAdding("link") },
    ],
  })
  return (
    <section className="flex flex-col items-start gap-2 text-sm">
      <h2 className="font-semibold">
        <Trans>Issues</Trans>
      </h2>
      {issues.length > 0 && (
        <ItemGroup className="gap-0!">
          {issues.map(({ id, key, title, state, url }) => (
            <Item key={id} size="xs" role="listitem" className="px-0">
              <ItemContent className="min-w-0">
                <ItemTitle>
                  <a href={url} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">
                    {title || key}
                  </a>
                </ItemTitle>
                <ItemDescription>{[key, state].filter(Boolean).join(" · ")}</ItemDescription>
              </ItemContent>
              <ItemActions>
                <IconButton
                  size="icon-xs"
                  label={t`Unlink ${key}`}
                  disabled={unlink.isPending}
                  onClick={() => unlink.mutate(id)}
                >
                  <XIcon />
                </IconButton>
              </ItemActions>
            </Item>
          ))}
        </ItemGroup>
      )}
      <ErrorAlert error={unlink.error} />
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          title={`${create} (${SHORTCUTS.createIssue})`}
          onClick={() => setAdding("create")}
        >
          {create}
        </Button>
        <Button
          size="sm"
          variant="outline"
          title={`${link} (${SHORTCUTS.linkIssue})`}
          onClick={() => setAdding("link")}
        >
          {link}
        </Button>
      </div>
      {adding && (
        <IssueDialog
          subject={{ kind: "idea", id: idea.id }}
          draft={{ title: idea.title, body: idea.body.trim() }}
          create={adding === "create"}
          onClose={() => setAdding(undefined)}
        />
      )}
    </section>
  )
}

function History({ idea }: { idea: Discussion }) {
  const { i18n } = useLingui()
  const text = useEnumText()
  const members = useMemberMap()
  const { data } = useStageChanges(idea.id)
  if (!data?.length) return null
  return (
    <section className="flex flex-col gap-2 text-sm">
      <h2 className="font-semibold">
        <Trans>Stage history</Trans>
      </h2>
      <ol className="flex flex-col gap-3">
        {data.map((c) => {
          const who = c.member_id ? members.get(c.member_id) : undefined
          const progress = c.progress ? text.progress[c.progress] : ""
          const set = c.progress_set
          return (
            <li key={c.id}>
              {text.stage[c.from_stage]} → {text.stage[c.to_stage]}
              <p className="text-muted-foreground">
                {[formatDateTime(c.created_at, i18n.locale), who && memberName(who)].filter(Boolean).join(" · ")}
              </p>
              {progress && set > 0 && (
                <p className="text-muted-foreground">
                  <Trans>
                    Linked feedback set to {progress}: {set}
                  </Trans>
                </p>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}

export function IdeaAside({ idea, product }: { idea: Discussion; product?: string }) {
  const { t, i18n } = useLingui()
  const rows: [string, React.ReactNode][] = [[t`Votes`, new Intl.NumberFormat(i18n.locale).format(idea.votes)]]
  if (product) rows.push([t`Product`, product])
  return (
    <>
      <Facts rows={rows} />
      <Issues idea={idea} />
      <History idea={idea} />
    </>
  )
}
