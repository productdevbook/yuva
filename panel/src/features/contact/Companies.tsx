import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ChevronRightIcon, InfoIcon } from "lucide-react"
import { Fragment, useMemo, useState } from "react"
import { Link } from "@hamur/adapter-react"

import { Choices } from "@/components/Choices"
import { EmptyPage } from "@/components/EmptyPage"
import { PersonAvatar } from "@/components/PersonAvatar"
import { ProductMark } from "@/components/ProductMark"
import { TableBox } from "@/components/TableBox"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { groupCompanies, type Company } from "@/features/contact/companyGroups"
import type { Directory } from "@/features/contact/directory"
import { usePersonName } from "@/features/contact/name"
import type { Contact } from "@/lib/api"
import { formatRelative, initials } from "@/lib/format"
import { productOf, useProducts } from "@/lib/products"
import { useMinute } from "@/lib/sla"
import { cn } from "@/lib/utils"

function useWhen() {
  const { i18n } = useLingui()
  const now = useMinute()
  return (at?: string) => (at ? formatRelative(at, i18n.locale, now) : "")
}

function Open({ n }: { n: number }) {
  const { i18n } = useLingui()
  if (n === 0) return <span className="text-muted-foreground">—</span>
  const count = new Intl.NumberFormat(i18n.locale).format(n)
  return (
    <span className="text-warn">
      <Trans>{count} open</Trans>
    </span>
  )
}

function Marks({ company }: { company: Company }) {
  const products = useProducts()
  const own = company.inboxes.map((i) => productOf(products, i.id)?.inbox).filter((i) => i !== undefined)
  if (own.length === 0) return null
  return (
    <span className="flex items-center gap-1.5">
      {own.slice(0, 3).map((i) => (
        <ProductMark key={i.id} inbox={i} size="sm" />
      ))}
      {own.length === 1 && <span className="max-w-32 truncate">{own[0].name}</span>}
    </span>
  )
}

function Member({ contact, search }: { contact: Contact; search: string }) {
  const name = usePersonName()(contact)
  const when = useWhen()
  const { conversations = 0, open_conversations: open = 0, last_seen_at: seen } = contact.activity ?? {}
  return (
    <TableRow className="relative bg-muted/30">
      <TableCell className="ps-14!">
        <span className="flex items-center gap-3">
          <PersonAvatar name={name} size="sm" />
          <span className="flex min-w-0 flex-col">
            <Link
              to={`/contacts/${contact.id}${search}`}
              className="truncate font-medium outline-none after:absolute after:inset-0 focus-visible:underline"
            >
              {name}
            </Link>
            {contact.emails[0] && <span className="truncate text-muted-foreground">{contact.emails[0]}</span>}
          </span>
        </span>
      </TableCell>
      <TableCell className="hidden text-muted-foreground md:table-cell">
        {conversations > 0 ? (
          <Plural value={conversations} one="# conversation" other="# conversations" />
        ) : (
          <Trans>No conversations</Trans>
        )}
      </TableCell>
      <TableCell className="hidden sm:table-cell">
        <Open n={open} />
      </TableCell>
      <TableCell className="hidden lg:table-cell" colSpan={2} />
      <TableCell className="hidden text-end text-muted-foreground sm:table-cell">{when(seen)}</TableCell>
    </TableRow>
  )
}

function Row({ company, search }: { company: Company; search: string }) {
  const { t } = useLingui()
  const [open, setOpen] = useState(false)
  const name = usePersonName()
  const when = useWhen()
  const size = company.people.length
  return (
    <Fragment>
      <TableRow className="relative">
        <TableCell className="w-full max-w-0">
          <span className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon-sm"
              className="relative z-1 -ms-2"
              aria-expanded={open}
              aria-label={open ? t`Hide the people of ${company.name}` : t`Show the people of ${company.name}`}
              onClick={() => setOpen(!open)}
            >
              <ChevronRightIcon className={cn("transition-transform rtl:rotate-180", open && "rotate-90")} />
            </Button>
            <span
              aria-hidden
              className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-xs font-medium"
            >
              {initials(company.name)}
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-medium" dir="auto">
                {company.name}
              </span>
              <span className="truncate text-muted-foreground">
                {company.domain && company.domain !== company.name ? company.domain : null}
                <span className="sm:hidden">
                  {company.domain && company.domain !== company.name && " · "}
                  <Plural value={size} one="# person" other="# people" />
                </span>
              </span>
            </span>
          </span>
        </TableCell>
        <TableCell className="hidden md:table-cell">
          <span className="flex items-center gap-2">
            <span className="flex -space-x-1.5">
              {company.people.slice(0, 3).map((c) => (
                <PersonAvatar key={c.id} name={name(c)} size="sm" />
              ))}
            </span>
            <span className="text-muted-foreground">
              <Plural value={size} one="# person" other="# people" />
            </span>
          </span>
        </TableCell>
        <TableCell className="hidden sm:table-cell">
          <Open n={company.open} />
        </TableCell>
        <TableCell className="hidden lg:table-cell">{company.plan ?? "—"}</TableCell>
        <TableCell className="hidden lg:table-cell">
          <Marks company={company} />
        </TableCell>
        <TableCell className="hidden text-end text-muted-foreground sm:table-cell">{when(company.last)}</TableCell>
      </TableRow>
      {open && company.people.map((c) => <Member key={c.id} contact={c} search={search} />)}
      {open && company.field && (
        <TableRow className="bg-muted/30">
          <TableCell colSpan={6} className="ps-14!">
            <Link
              to={`/contacts?${new URLSearchParams({ "attribute.company": company.field })}`}
              className="text-sm font-medium text-primary hover:underline"
            >
              <Trans>Find everyone at {company.name}</Trans>
            </Link>
          </TableCell>
        </TableRow>
      )}
    </Fragment>
  )
}

export function Companies({ directory, search }: { directory: Directory; search: string }) {
  const { t } = useLingui()
  const { companies: all, alone } = useMemo(() => groupCompanies(directory.people), [directory.people])
  const [text, setText] = useState("")
  const [show, setShow] = useState<"all" | "open">("all")
  const count = all.length
  const waiting = all.filter((c) => c.open > 0).length
  const needle = text.trim().toLocaleLowerCase()
  const companies = all.filter(
    (c) =>
      (show === "all" || c.open > 0) &&
      (!needle || c.name.toLocaleLowerCase().includes(needle) || !!c.domain?.includes(needle))
  )
  if (count === 0)
    return (
      <EmptyPage
        title={<Trans>No companies yet</Trans>}
        text={<Trans>People are grouped by their Company field, or by the domain of a work e-mail address.</Trans>}
      />
    )
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        <Plural value={count} one="# company" other="# companies" />
        {" · "}
        <Plural
          value={waiting}
          _0="none with an open conversation"
          one="# with an open conversation"
          other="# with an open conversation"
        />
        {" · "}
        <Plural
          value={alone}
          _0="everyone belongs to a company"
          one="# person without a company"
          other="# people without a company"
        />
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t`Search by company name or domain`}
          aria-label={t`Search companies`}
          className="max-w-sm min-w-0 flex-1"
        />
        <Choices
          size="sm"
          label={t`Companies`}
          value={show}
          onChange={setShow}
          options={[
            [
              "all",
              <Fragment key="all">
                <Trans>All · {count}</Trans>
              </Fragment>,
            ],
            [
              "open",
              <Fragment key="open">
                <Trans>With an open conversation · {waiting}</Trans>
              </Fragment>,
            ],
          ]}
        />
      </div>
      <TableBox>
        <Table aria-label={t`Companies`}>
          <TableHeader>
            <TableRow>
              <TableHead>{t`Company`}</TableHead>
              <TableHead className="hidden md:table-cell">{t`People`}</TableHead>
              <TableHead className="hidden sm:table-cell">{t`Open conversations`}</TableHead>
              <TableHead className="hidden lg:table-cell">{t`Plan`}</TableHead>
              <TableHead className="hidden lg:table-cell">{t`Products`}</TableHead>
              <TableHead className="hidden text-end sm:table-cell">{t`Last activity`}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {companies.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                  <Trans>No company matches</Trans>
                </TableCell>
              </TableRow>
            )}
            {companies.map((c) => (
              <Row key={c.key} company={c} search={search} />
            ))}
          </TableBody>
        </Table>
      </TableBox>
      <section className="flex flex-col gap-2 rounded-lg bg-band p-4 text-sm">
        <h2 className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
          <InfoIcon className="size-3.5" aria-hidden />
          <Trans>How companies are found</Trans>
        </h2>
        <ol className="flex list-decimal flex-col gap-1 ps-5">
          <li>
            <Trans>The person’s Company field, when it is filled in.</Trans>
          </li>
          <li>
            <Trans>Otherwise the domain of their work e-mail address.</Trans>
          </li>
          <li>
            <Trans>Addresses at e-mail services open to everyone are not grouped.</Trans>
          </li>
        </ol>
        {directory.query.hasNextPage && (
          <p className="text-muted-foreground">
            <Trans>Grouped from the people loaded so far; show more people to include the rest.</Trans>
          </p>
        )}
      </section>
    </div>
  )
}
