import { Trans, useLingui } from "@lingui/react/macro"
import { ChevronDownIcon, CircleAlertIcon, CircleCheckIcon, ShieldCheckIcon, TriangleAlertIcon } from "lucide-react"
import { Fragment, useRef } from "react"

import { LinkButton } from "@/components/LinkButton"
import { Page } from "@/components/Page"
import { ProductMark } from "@/components/ProductMark"
import { RowSkeletons } from "@/components/RowSkeletons"
import { SearchField } from "@/components/SearchField"
import { Badge } from "@/components/ui/badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Box, BoxTable } from "@/features/broadcasts/Box"
import { CampaignNav, DELIVERABILITY } from "@/features/broadcasts/CampaignNav"
import { CountTabs } from "@/features/broadcasts/CountTabs"
import { useLists } from "@/features/broadcasts/listQueries"
import { addressOf } from "@/features/broadcasts/sender"
import { SenderIdentity } from "@/features/broadcasts/sending/SenderIdentity"
import { useSenderRows, type SenderRow, type SenderStatus } from "@/features/broadcasts/sending/senders"
import { useScoped } from "@/features/broadcasts/useScoped"
import { channelTabLink } from "@/features/settings/products/channelState"
import { useAddress } from "@/hooks/use-address"
import { usePageActions } from "@/lib/pageActions"
import { useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

function useStatusText(): Record<SenderStatus, string> {
  const { t } = useLingui()
  return {
    ready: t`Ready`,
    no_channel: t`No e-mail channel`,
    no_smtp: t`Cannot send`,
    no_from: t`No From address`,
    no_footer: t`Footer missing`,
  }
}

function Status({ status }: { status: SenderStatus }) {
  const text = useStatusText()
  const Icon = status === "ready" ? CircleCheckIcon : status === "no_footer" ? TriangleAlertIcon : CircleAlertIcon
  const color = status === "ready" ? "text-good" : status === "no_footer" ? "text-warn" : "text-late"
  return (
    <Badge variant="outline">
      <Icon className={color} />
      {text[status]}
    </Badge>
  )
}

function Sending({ row }: { row: SenderRow }) {
  const { t } = useLingui()
  const email = row.channel?.email
  if (!email) return null
  const own = email.broadcast_smtp?.host
  const rate = email.broadcast_rate
  return (
    <span className="flex flex-col">
      <span>{email.ses ? "Amazon SES" : own ? t`Own broadcast account` : t`Reply account`}</span>
      <span className="text-xs text-muted-foreground" dir="ltr">
        {rate > 0 ? t`${rate} e-mails a second` : (own ?? email.smtp?.host)}
      </span>
    </span>
  )
}

export function SendersPage() {
  const { t } = useLingui()
  const at = useScoped()
  const { canManage } = useSession()
  const { params, set } = useAddress()
  const input = useRef<HTMLInputElement>(null)
  const rows = useSenderRows()
  const lists = useLists("", false).data?.pages.flatMap((p) => p.items) ?? []
  const q = params.get("q") ?? ""
  const needle = q.trim().toLowerCase()
  const view = params.get("tab") === "ready" ? "ready" : params.get("tab") === "not" ? "not" : "all"
  const open = params.get("open")
  const listNames = (inboxId: string) =>
    lists
      .filter((l) => l.inbox_id === inboxId)
      .map((l) => l.name)
      .join(", ")
  const match = (r: SenderRow) =>
    !needle ||
    [r.product.inbox.name, r.channel?.name, addressOf(r.channel)].some((s) => s?.toLowerCase().includes(needle))
  const inView = (r: SenderRow, v: string) => v === "all" || (v === "ready") === (r.status === "ready")
  const shown = rows?.filter((r) => match(r) && inView(r, view)) ?? []
  const broken = rows?.find((r) => r.status === "no_smtp" || r.status === "no_from")
  usePageActions({
    title: t`Senders`,
    actions: [{ id: "senders-search", label: t`Search senders`, run: () => input.current?.focus() }],
  })
  const n = rows?.length ?? 0
  return (
    <Page
      title={t`Campaigns`}
      heading={t`Senders`}
      note={rows && `· ${n}`}
      tabs={<CampaignNav />}
      actions={
        <LinkButton variant="outline" to={at(DELIVERABILITY)}>
          <ShieldCheckIcon data-icon="inline-start" />
          <Trans>Deliverability</Trans>
        </LinkButton>
      }
    >
      <p className="-mt-2 text-sm text-muted-foreground lg:-mt-4">
        <Trans>
          Each product's broadcasts go from its own address with its own legal details. The law asks every marketing
          mail to say who sends it and how to reach them; Yuva puts this in the footer of every broadcast and sends none
          without it.
        </Trans>
      </p>
      {broken?.channel && (
        <Box
          tone="late"
          className="bg-late/5"
          foot={
            canManage && (
              <LinkButton className="ms-auto" to={channelTabLink(broken.channel, "settings")}>
                <Trans>Add the SMTP account</Trans>
              </LinkButton>
            )
          }
        >
          <div className="flex items-start gap-3 p-4 text-sm">
            <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-late" />
            <p className="flex flex-col gap-1">
              <span className="font-medium">
                <Trans>{broken.channel.name} cannot send e-mail</Trans>
              </span>
              <span className="text-muted-foreground">
                <Trans>
                  Broadcasts, test mails and list confirmations from {broken.product.inbox.name} cannot go out until it
                  has an SMTP account.
                </Trans>
              </span>
            </p>
          </div>
        </Box>
      )}
      <SearchField
        input={input}
        label={t`Search senders`}
        placeholder={t`Product, name or address`}
        value={q}
        onChange={(v) => set({ q: v })}
      />
      <Box
        head={
          <CountTabs
            label={t`Show`}
            value={view}
            items={[
              ["all", t`All`, n],
              ["ready", t`Ready to send`, rows?.filter((r) => inView(r, "ready")).length],
              ["not", t`Not ready`, rows?.filter((r) => inView(r, "not")).length],
            ]}
            onChange={(v) => set({ tab: v === "all" ? "" : v })}
          />
        }
      >
        {!rows ? (
          <RowSkeletons />
        ) : (
          <BoxTable>
            <Table aria-label={t`Senders`}>
              <TableHeader>
                <TableRow>
                  <TableHead>{t`Product`}</TableHead>
                  <TableHead className="hidden md:table-cell">{t`Sender`}</TableHead>
                  <TableHead className="hidden lg:table-cell">{t`Footer`}</TableHead>
                  <TableHead className="hidden xl:table-cell">{t`Sending`}</TableHead>
                  <TableHead>{t`Status`}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((r) => {
                  const id = r.product.id
                  const here = open === id
                  const s = r.product.inbox.sender
                  return (
                    <Fragment key={id}>
                      <TableRow
                        className={cn("relative cursor-pointer", here && "bg-muted/50")}
                        onClick={() => set({ open: here ? "" : id })}
                      >
                        <TableCell className="w-full max-w-0 md:w-auto md:max-w-none">
                          <span className="flex items-start gap-3">
                            <ProductMark inbox={r.product.inbox} size="sm" className="mt-0.5" />
                            <span className="flex min-w-0 flex-col">
                              <button
                                type="button"
                                aria-expanded={here}
                                className="truncate text-start font-medium outline-none focus-visible:underline"
                              >
                                {r.product.inbox.name}
                              </button>
                              <span className="truncate text-xs text-muted-foreground">
                                {listNames(r.product.inbox.id)}
                              </span>
                              <span className="truncate font-mono text-xs text-muted-foreground md:hidden" dir="ltr">
                                {addressOf(r.channel)}
                              </span>
                            </span>
                          </span>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          {r.channel && (
                            <span className="flex flex-col">
                              <span className="font-medium">{r.channel.name}</span>
                              <span className="font-mono text-xs text-muted-foreground" dir="ltr">
                                {addressOf(r.channel)}
                              </span>
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="hidden max-w-56 lg:table-cell">
                          <span className="flex flex-col">
                            <span className="truncate">{s.legal_name}</span>
                            <span className="truncate text-xs text-muted-foreground">{s.postal_address}</span>
                          </span>
                        </TableCell>
                        <TableCell className="hidden xl:table-cell">
                          <Sending row={r} />
                        </TableCell>
                        <TableCell>
                          <span className="flex items-center justify-end gap-2">
                            <Status status={r.status} />
                            <ChevronDownIcon
                              aria-hidden
                              className={cn("size-4 text-muted-foreground transition-transform", here && "rotate-180")}
                            />
                          </span>
                        </TableCell>
                      </TableRow>
                      {here && canManage && (
                        <TableRow className="hover:bg-transparent">
                          <TableCell colSpan={5} className="bg-band/50 p-4 whitespace-normal">
                            <SenderIdentity
                              key={r.product.inbox.updated_at}
                              inbox={r.product.inbox}
                              list={lists.find((l) => l.inbox_id === r.product.inbox.id)?.name}
                              onClose={() => set({ open: "" })}
                            />
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  )
                })}
              </TableBody>
            </Table>
          </BoxTable>
        )}
      </Box>
      <p className="text-center text-sm text-muted-foreground">
        <Trans>Each product's sending reputation is kept apart from the others.</Trans>
      </p>
    </Page>
  )
}
