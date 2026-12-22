import { Trans, useLingui } from "@lingui/react/macro"
import { Link } from "@hamur/adapter-react"

import { useList, useLists } from "@/features/broadcasts/listQueries"
import { usePublicError } from "@/features/public/errors"
import { useGo } from "@/features/public/useGo"
import { ApiError, type Changelog } from "@/lib/api"

const REFUSALS = ["list_kind", "hosted_page_unavailable"]

const aboutList = (err: unknown) =>
  err instanceof ApiError && (REFUSALS.includes(err.code ?? "") || !!err.detail?.startsWith("subscribe_list_id"))

export function useSubscribeList(changelog: Changelog, error: unknown) {
  const { t } = useLingui()
  const { at } = useGo()
  const errorText = usePublicError()
  const lists = useLists(changelog.inbox_id, false)
  const chosen = useList(changelog.subscribe_list_id ?? "").data
  const offered = (lists.data?.pages.flatMap((p) => p.items) ?? []).filter(
    (l) => l.kind === "list" && l.hosted_page.enabled && l.public && l.sender_ready
  )
  const options = offered.map((l): [string, string] => [l.id, l.name])
  const id = changelog.subscribe_list_id
  if (id && !offered.some((l) => l.id === id)) options.unshift([id, chosen?.name ?? "…"])
  const none = !!lists.data && offered.length === 0
  const toLists = (
    <Link to={at("/broadcasts/lists")} className="underline underline-offset-4 hover:text-foreground">
      <Trans>Open Lists</Trans>
    </Link>
  )
  return {
    key: "subscribe_list_id" as const,
    kind: "select" as const,
    label: <Trans>Subscribe by e-mail list</Trans>,
    options,
    hint: lists.error ? (
      errorText(lists.error)
    ) : none ? (
      <>
        <Trans>No list of this inbox has a sign-up page yet.</Trans> {toLists}
      </>
    ) : (
      <Trans>The public pages link to this list’s sign-up page.</Trans>
    ),
    warning: id && !changelog.subscribe_available && (
      <span>
        <Trans>The public pages hide the link: this list’s sign-up page is not available now.</Trans> {toLists}
      </span>
    ),
    refused: aboutList(error)
      ? t`Choose a public list of this inbox that has its sign-up page on and a channel that can send.`
      : undefined,
  }
}
