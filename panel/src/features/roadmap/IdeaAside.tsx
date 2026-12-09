import { Trans, useLingui } from "@lingui/react/macro"
import { XIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { CopyValue } from "@/components/CopyValue"
import { ProductMark } from "@/components/ProductMark"
import { Side } from "@/components/Side"
import { IconButton } from "@/components/IconButton"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Item, ItemActions, ItemContent, ItemDescription, ItemGroup, ItemTitle } from "@/components/ui/item"
import { IssueDialog } from "@/features/linking/IssueDialog"
import { AssigneeSide } from "@/features/discussions/AssigneeSide"
import { Voters } from "@/features/roadmap/Voters"
import { StageIcon } from "@/features/roadmap/StageIcon"
import { useStageChanges, useUnlinkIssue, type Board } from "@/features/roadmap/queries"
import type { Discussion, IdeaStage } from "@/lib/api"
import { useEnumText } from "@/lib/enums"
import { useAltKey } from "@/hooks/use-alt-key"
import { formatDate, formatDateTime } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { usePageActions } from "@/lib/pageActions"
import { alt, SHORTCUTS } from "@/lib/shortcuts"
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
    <Side title={<Trans>Issues</Trans>}>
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
    </Side>
  )
}

function History({ idea }: { idea: Discussion }) {
  const { i18n } = useLingui()
  const text = useEnumText()
  const members = useMemberMap()
  const { data } = useStageChanges(idea.id)
  if (!data?.length) return null
  return (
    <Side title={<Trans>Stage history</Trans>}>
      <ol className="flex flex-col gap-3">
        {data.map((c) => {
          const who = c.member_id ? members.get(c.member_id) : undefined
          const progress = c.progress ? text.progress[c.progress] : ""
          const set = c.progress_set
          return (
            <li key={c.id} className="flex gap-2">
              <span className="mt-0.5 [&_svg]:size-4">
                <StageIcon stage={c.to_stage} />
              </span>
              <span className="flex flex-col">
                <span className="font-medium">{text.stage[c.to_stage]}</span>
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
              </span>
            </li>
          )
        })}
      </ol>
    </Side>
  )
}

export function StageBadge({ stage }: { stage: IdeaStage }) {
  const text = useEnumText()
  return (
    <Badge variant="outline" className="gap-1.5 rounded-full [&_svg]:size-3.5">
      <StageIcon stage={stage} />
      {text.stage[stage]}
    </Badge>
  )
}

export function IdeaAside({ idea, board }: { idea: Discussion; board?: Board }) {
  const { t, i18n } = useLingui()
  const product = productOf(useProducts(), board?.inbox_id ?? idea.inbox_id ?? null)
  const [voters, setVoters] = useState(false)
  useAltKey("KeyV", () => idea.votes > 0 && setVoters(true))
  usePageActions(
    {
      title: t`Votes`,
      actions:
        idea.votes > 0
          ? [{ id: "idea-voters", label: t`Who voted`, keys: `${alt} v`, run: () => setVoters(true) }]
          : [],
    },
    false
  )
  const address = board?.public && idea.state === "published" ? `${board.url}/ideas/${idea.id}` : ""
  return (
    <>
      {idea.stage && (
        <Side title={<Trans>Stage</Trans>}>
          <span className="flex items-center gap-2">
            <StageBadge stage={idea.stage} />
            {idea.stage_changed_at && (
              <span className="text-xs text-muted-foreground">{formatDate(idea.stage_changed_at, i18n.locale)}</span>
            )}
          </span>
          {idea.stage === "shipped" && (
            <p className="text-xs text-muted-foreground">
              <Trans>Shipped ideas take no new votes.</Trans>
            </p>
          )}
        </Side>
      )}
      <Side title={<Trans>Votes</Trans>}>
        <p className="text-2xl font-medium tabular-nums">
          {new Intl.NumberFormat(i18n.locale).format(idea.votes)}{" "}
          <span className="text-sm font-normal text-muted-foreground">{t`votes`}</span>
        </p>
        {idea.votes > 0 && (
          <Button variant="outline" size="sm" className="self-start" title={`${alt} V`} onClick={() => setVoters(true)}>
            <Trans>Who voted</Trans>
          </Button>
        )}
      </Side>
      <AssigneeSide d={idea} />
      {product && board && (
        <Side title={<Trans>Product</Trans>}>
          <span className="flex items-center gap-2">
            <ProductMark inbox={product.inbox} size="sm" />
            {product.inbox.name}
            <span className="text-muted-foreground">· {board.name}</span>
          </span>
        </Side>
      )}
      <Issues idea={idea} />
      <History idea={idea} />
      {voters && <Voters id={idea.id} onClose={() => setVoters(false)} />}
      {address && (
        <Side title={<Trans>Public address</Trans>}>
          <span className="rounded-md bg-muted px-2 py-1.5 font-mono text-xs" dir="ltr">
            <CopyValue value={address} />
          </span>
        </Side>
      )}
    </>
  )
}
