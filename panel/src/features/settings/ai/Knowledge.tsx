import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { FileTextIcon, NotebookPenIcon, PaperclipIcon, type LucideIcon } from "lucide-react"
import { useEffect, useState } from "react"
import { Link } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { ListError } from "@/components/ListError"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Dot } from "@/components/SettingsBlocks"
import { Card, CardFoot } from "@/components/SettingsCard"
import { TableBox } from "@/components/TableBox"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { articleLink, useHelpCenters } from "@/features/help/centerQueries"
import { articleTitle } from "@/features/help/text"
import { beingRead, canRetry, toldOf, toldOfArticle, type Told } from "@/features/settings/ai/changes"
import { fitsWhole } from "@/features/settings/ai/cost"
import { ReadState, ToldText, useDocumentReason } from "@/features/settings/ai/DocumentState"
import { FileButton } from "@/features/settings/ai/FileButton"
import { useAiDocuments, useCenterArticles, useInboxAi, useSaveInboxAi } from "@/features/settings/ai/queries"
import { RetryButton } from "@/features/settings/ai/RetryButton"
import { textLink, useAiError, useMoney } from "@/features/settings/ai/text"
import { SwitchField } from "@/features/settings/inputs"
import type { AiDocument, AiInbox } from "@/lib/api"
import { useLanguageName } from "@/lib/format"
import { useSession } from "@/lib/session"

const POLL_LIMIT_MS = 5 * 60_000

type Item = {
  id: string
  to: string
  title: string
  icon: LucideIcon
  kind: string
  locales: string[]
  told: Told
  document?: AiDocument
}

function Items({ inboxId, items }: { inboxId: string; items: Item[] }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const money = useMoney()
  const reason = useDocumentReason()
  const paid = items.some((i) => i.document?.cost_usd)
  const language = useLanguageName()
  const languages = ({ locales: [first, ...more] }: Item) =>
    first && (more.length > 0 ? `${language(first)} +${more.length}` : language(first))
  return (
    <TableBox bare>
      <Table aria-label={t`Knowledge`}>
        <TableHeader>
          <TableRow>
            <TableHead>
              <Trans>Title</Trans>
            </TableHead>
            <TableHead className="max-sm:hidden">
              <Trans>Language</Trans>
            </TableHead>
            <TableHead className="max-sm:hidden">
              <Trans>Who may be told</Trans>
            </TableHead>
            {paid && (
              <TableHead className="text-end max-sm:hidden">
                <Trans>Cost</Trans>
              </TableHead>
            )}
            <TableHead>
              <Trans>State</Trans>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((i) => {
            const { icon: Icon, document } = i
            const cost = document?.cost_usd ? money.exact(document.cost_usd) : ""
            return (
              <TableRow key={i.id} className="relative">
                <TableCell className="w-full max-w-0">
                  <span className="flex items-start gap-2">
                    <Icon role="img" aria-label={i.kind} className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                    <span className="flex min-w-0 flex-col">
                      <Link
                        to={i.to}
                        dir="auto"
                        className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
                      >
                        {i.title}
                      </Link>
                      <span className="truncate text-xs text-muted-foreground sm:hidden">
                        {languages(i)} · <ToldText told={i.told} />
                        {cost && ` · ${cost}`}
                      </span>
                      {document?.state === "failed" && (
                        <span className="text-xs whitespace-normal text-muted-foreground">
                          {reason(document.error)}
                        </span>
                      )}
                    </span>
                  </span>
                </TableCell>
                <TableCell className="max-sm:hidden">{languages(i)}</TableCell>
                <TableCell className="max-sm:hidden">
                  <ToldText told={i.told} />
                </TableCell>
                {paid && <TableCell className="text-end tabular-nums max-sm:hidden">{cost}</TableCell>}
                <TableCell>
                  <span className="flex items-center gap-2 max-sm:flex-col max-sm:items-end">
                    {document ? (
                      <ReadState state={document.state} />
                    ) : (
                      <Dot tone="good">
                        <Trans>Published</Trans>
                      </Dot>
                    )}
                    {canManage && document && canRetry(document) && (
                      <span className="relative z-1">
                        <RetryButton inboxId={inboxId} document={document} />
                      </span>
                    )}
                  </span>
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </TableBox>
  )
}

export function useStillMoving(left: number) {
  const [stuck, setStuck] = useState<number>()
  useEffect(() => {
    if (left === 0) return
    const id = setTimeout(() => setStuck(left), POLL_LIMIT_MS)
    return () => {
      clearTimeout(id)
      setStuck(undefined)
    }
  }, [left])
  return left > 0 && stuck !== left
}

export function Knowledge({ agent }: { agent: AiInbox }) {
  const { t } = useLingui()
  const { canManage } = useSession()
  const inboxId = agent.inbox_id
  const centers = useHelpCenters()
  const center = centers.data?.find((c) => c.inbox_id === inboxId)
  const documents = useAiDocuments(inboxId)
  const articles = useCenterArticles(center?.id ?? "", agent.use_help_center)
  const save = useSaveInboxAi(inboxId)
  const errorText = useAiError()

  const published: Item[] = []
  if (center && agent.use_help_center)
    for (const a of articles.data?.pages.flatMap((p) => p.items) ?? []) {
      const locales = a.translations.filter((x) => x.published_at).map((x) => x.locale)
      if (locales.length === 0) continue
      const first = locales.includes(center.default_locale) ? center.default_locale : locales[0]
      published.push({
        id: a.id,
        to: articleLink(center.id, a.id),
        title: articleTitle(a, first) || t`Untitled`,
        icon: FileTextIcon,
        kind: t`Article`,
        locales: [first, ...locales.filter((l) => l !== first)],
        told: toldOfArticle(a),
      })
    }
  const texts = (documents.data ?? []).map((d): Item => ({
    id: d.id,
    to: textLink(inboxId, d.id),
    title: d.title,
    icon: d.kind === "text" ? NotebookPenIcon : PaperclipIcon,
    kind: d.kind === "text" ? t`Text` : t`File`,
    locales: [d.locale],
    told: toldOf(d),
    document: d,
  }))
  const items = [...texts, ...published]
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = articles
  const more = hasNextPage && !isFetchNextPageError
  const hunting = more && published.length === 0
  useEffect(() => {
    if (hunting && !isFetchingNextPage) void fetchNextPage()
  }, [hunting, isFetchingNextPage, fetchNextPage])

  const unread = agent.knowledge.articles_waiting
  const left = unread + (documents.data ?? []).filter(beingRead).length
  const reading = left > 0
  const { refetch } = useInboxAi(inboxId, useStillMoving(left))
  useEffect(() => {
    if (!reading) void refetch()
  }, [reading, refetch])

  const failed = [documents, centers, articles].find((q) => q.error)
  if (failed) return <ListError error={failed.error} onRetry={() => void failed.refetch()} />
  if (!documents.data || !centers.data || (center && agent.use_help_center && !articles.data) || (hunting && !items[0]))
    return (
      <div aria-busy>
        <RowSkeletons count={4} />
      </div>
    )

  const toHelp = (
    <LinkButton variant="outline" size="sm" to={center ? `/knowledge/${center.id}` : "/knowledge"}>
      <Trans>Help center</Trans>
    </LinkButton>
  )
  const told = t`Customers`
  const { customer_tokens: size, customer_passages: passages } = agent.knowledge
  return (
    <Card
      title={
        items.length === 0 ? (
          <Trans>Knowledge</Trans>
        ) : fitsWhole(agent.model, size) ? (
          <Trans>Everything fits in one request</Trans>
        ) : (
          <Plural value={passages} one="The agent searches # passage" other="The agent searches # passages" />
        )
      }
      text={
        unread > 0 ? (
          <Plural value={unread} one="# article is still to be read." other="# articles are still to be read." />
        ) : (
          <Trans>The agent answers customers only from what is listed here as “{told}”.</Trans>
        )
      }
      rows={
        <div className="border-t">
          {items.length > 0 ? (
            <Items inboxId={inboxId} items={items} />
          ) : (
            <EmptyPage
              title={<Trans>Nothing to answer from yet</Trans>}
              text={<Trans>Publish articles in the help center, or add a text for the agent alone.</Trans>}
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  {canManage && (
                    <>
                      <LinkButton size="sm" to={textLink(inboxId, "new")}>
                        <Trans>Add text</Trans>
                      </LinkButton>
                      <FileButton inboxId={inboxId}>
                        <Trans>Add file</Trans>
                      </FileButton>
                    </>
                  )}
                  {toHelp}
                </div>
              }
            />
          )}
          {hasNextPage && items.length > 0 && (
            <CardFoot>
              <Button variant="ghost" size="sm" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>
                <Trans>Show more</Trans>
              </Button>
            </CardFoot>
          )}
        </div>
      }
      foot={items.length > 0 && toHelp}
    >
      {canManage && center && (
        <>
          <SwitchField
            id="agent-help"
            label={<Trans>Use the help center</Trans>}
            checked={agent.use_help_center}
            disabled={save.isPending}
            onChange={(on) => save.mutate({ use_help_center: on })}
          />
          <ErrorAlert error={errorText(save.error)} />
        </>
      )}
    </Card>
  )
}
