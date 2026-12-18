import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SearchField } from "@/components/SearchField"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Box, BoxTable } from "@/features/broadcasts/Box"
import { CountTabs } from "@/features/broadcasts/CountTabs"
import { broadcastLink } from "@/features/broadcasts/link"
import { useSuppressions } from "@/features/broadcasts/sending/rateQueries"
import { useScoped } from "@/features/broadcasts/useScoped"
import { MoreButton } from "@/features/inbox/MoreButton"
import { useDebounced } from "@/hooks/use-debounced"
import type { SuppressionKind, SuppressionReason } from "@/lib/api"
import { formatShort } from "@/lib/format"

type Show = SuppressionReason | "all"

function useKindText(): Record<SuppressionKind, string> {
  const { t } = useLingui()
  return {
    mailbox_missing: t`The mailbox does not exist`,
    mailbox_full: t`The mailbox is full`,
    domain_no_mail: t`The domain takes no mail`,
    rejected: t`Refused by the mail server`,
    spam_report: t`Reported as spam`,
    other: t`Bounced`,
  }
}

export function Blocked({ listId = "" }: { listId?: string }) {
  const { t, i18n } = useLingui()
  const at = useScoped()
  const kinds = useKindText()
  const [show, setShow] = useState<Show>("all")
  const [query, setQuery] = useState("")
  const q = useDebounced(query.trim(), 300)
  const list = useSuppressions(show === "all" ? "" : show, q, listId)
  const items = list.data?.pages.flatMap((p) => p.items) ?? []
  const counts = list.data?.pages[0]?.counts
  return (
    <Box
      title={listId ? undefined : <Trans>Blocked addresses</Trans>}
      head={
        <CountTabs<Show>
          label={t`Show`}
          value={show}
          items={[
            ["all", t`All`, counts?.all],
            ["bounce", t`Bounced`, counts?.bounce],
            ["complaint", t`Reported as spam`, counts?.complaint],
          ]}
          onChange={setShow}
        />
      }
      foot={
        <Trans>
          Broadcasts skip these addresses.{" "}
          {listId ? "The people stay subscribed." : "Support replies still reach them."}
        </Trans>
      }
    >
      <div className="flex border-b p-2">
        <SearchField
          label={t`Search blocked addresses`}
          placeholder={t`At least 3 letters of the address`}
          value={query}
          onChange={setQuery}
        />
      </div>
      {list.error && !list.data ? (
        <div className="p-4">
          <ErrorAlert error={list.error} onRetry={() => void list.refetch()} />
        </div>
      ) : list.isPending ? (
        <RowSkeletons count={3} />
      ) : items.length === 0 ? (
        <EmptyPage title={q ? <Trans>Nobody matches.</Trans> : <Trans>No blocked addresses</Trans>} />
      ) : (
        <BoxTable>
          <Table aria-label={t`Blocked addresses`}>
            <TableHeader>
              <TableRow>
                <TableHead>{t`Address`}</TableHead>
                <TableHead className="hidden md:table-cell">{t`Why`}</TableHead>
                <TableHead className="hidden lg:table-cell">{t`Broadcast`}</TableHead>
                <TableHead className="text-end">{t`Since`}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((s) => (
                <TableRow key={`${s.email}|${s.scope}`}>
                  <TableCell className="max-w-0 md:max-w-none">
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate font-medium" dir="ltr" title={s.detail}>
                        {s.email}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        {s.contact?.name}
                        <span className="md:hidden">
                          {s.contact?.name && " · "}
                          {kinds[s.kind]}
                        </span>
                      </span>
                    </span>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{kinds[s.kind]}</TableCell>
                  <TableCell className="hidden lg:table-cell">
                    {s.broadcast ? (
                      <Link
                        to={at(broadcastLink(s.broadcast.id))}
                        className="underline-offset-4 hover:underline"
                        dir="auto"
                      >
                        {s.broadcast.name}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-end whitespace-nowrap text-muted-foreground">
                    {formatShort(s.created_at, i18n.locale)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </BoxTable>
      )}
      <MoreButton query={list} />
    </Box>
  )
}
