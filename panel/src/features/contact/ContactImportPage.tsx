import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ChevronLeftIcon, FileSpreadsheetIcon } from "lucide-react"
import { Suspense } from "react"
import { Link } from "@hamur/adapter-react"

import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { LinkButton } from "@/components/LinkButton"
import { Page } from "@/components/Page"
import { PickSelect } from "@/components/PickSelect"
import { ProductMark } from "@/components/ProductMark"
import { RowSkeletons } from "@/components/RowSkeletons"
import { Side } from "@/components/Side"
import { Field, FieldLabel } from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { listLink, useLists } from "@/features/broadcasts/listQueries"
import { useAddress } from "@/hooks/use-address"
import type { MailingList } from "@/lib/api"
import { lazy } from "@/lib/lazy"
import { productOf, useProduct, useProducts } from "@/lib/products"
import { useSession } from "@/lib/session"

const ContactImports = lazy(() =>
  import("@/features/contact/import/ContactImports").then((m) => ({ default: m.ContactImports }))
)
const Imports = lazy(() => import("@/features/broadcasts/lists/import/Imports").then((m) => ({ default: m.Imports })))

function Target({ list }: { list: MailingList }) {
  const { i18n } = useLingui()
  const products = useProducts()
  const subscribed = new Intl.NumberFormat(i18n.locale).format(list.counts.subscribed)
  return (
    <Side title={<Trans>Target list</Trans>}>
      <Link to={listLink(list.id)} className="flex items-center gap-2 font-medium hover:underline">
        <ProductMark inbox={productOf(products, list.inbox_id)?.inbox} size="sm" />
        <span className="truncate">{list.name}</span>
      </Link>
      <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-2">
        <dt className="text-muted-foreground">
          <Trans>Subscribers</Trans>
        </dt>
        <dd className="tabular-nums">{subscribed}</dd>
        <dt className="text-muted-foreground">
          <Trans>Sender</Trans>
        </dt>
        <dd className={list.sender_ready ? undefined : "text-warn"}>
          {list.sender_ready ? <Trans>Ready</Trans> : <Trans>Not ready yet</Trans>}
        </dd>
      </dl>
    </Side>
  )
}

function Where({
  people,
  list,
  onChange,
}: {
  people: boolean
  list?: MailingList
  onChange: (people: boolean) => void
}) {
  const { t, i18n } = useLingui()
  const subscribed = list ? new Intl.NumberFormat(i18n.locale).format(list.counts.subscribed) : ""
  const name = list?.name ?? ""
  return (
    <fieldset className="flex max-w-160 flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">
        <Trans>Where</Trans>
      </legend>
      <RadioGroup
        aria-label={t`Where`}
        value={people ? "people" : "list"}
        onValueChange={(v) => onChange(v === "people")}
      >
        <Field orientation="horizontal">
          <RadioGroupItem id="import-to-list" value="list" />
          <FieldLabel htmlFor="import-to-list" className="flex-wrap font-normal">
            <span className="font-medium">
              <Trans>As people and subscribers of a list</Trans>
            </span>
            {list && (
              <span className="text-muted-foreground">
                <Trans>
                  List: {name} · {subscribed} subscribers
                </Trans>
              </span>
            )}
          </FieldLabel>
        </Field>
        <Field orientation="horizontal">
          <RadioGroupItem id="import-to-people" value="people" />
          <FieldLabel htmlFor="import-to-people" className="flex-wrap font-normal">
            <span className="font-medium">
              <Trans>Only as people, without adding them to a list</Trans>
            </span>
            <span className="text-muted-foreground">
              <Trans>To bring a customer list in without subscribing anyone.</Trans>
            </span>
          </FieldLabel>
        </Field>
      </RadioGroup>
    </fieldset>
  )
}

function Aside({ list }: { list?: MailingList }) {
  return (
    <>
      {list && <Target list={list} />}
      <Side title={<Trans>What happens to people</Trans>}>
        <p className="text-muted-foreground">
          <Trans>
            A row whose address belongs to a person already known is added to that person; their name and language are
            filled in when empty. An address nobody has yet becomes a new person and appears under People.
          </Trans>
        </p>
        <p className="text-muted-foreground">
          <Trans>Fields and attributes a person already has are not changed.</Trans>
        </p>
      </Side>
      <Side title={<Trans>Who can start</Trans>}>
        <p className="text-muted-foreground">
          <Trans>
            Owners and admins. Imports in a workspace run one after another, and keep running when you leave this page.
          </Trans>
        </p>
      </Side>
    </>
  )
}

export function ContactImportPage() {
  const { t } = useLingui()
  const { canManage } = useSession()
  const { params, set } = useAddress()
  const product = useProduct().id
  const lists = useLists(product, false)
  const all = (lists.data?.pages.flatMap((p) => p.items) ?? []).filter((l) => l.kind === "list" && !l.archived_at)
  const chosen = params.get("list") ?? ""
  const list = all.find((l) => l.id === chosen) ?? (all.length === 1 ? all[0] : undefined)
  const many = all.length > 1
  const people = params.get("to") === "people" || (!lists.isPending && all.length === 0)
  return (
    <Page
      back={
        <LinkButton variant="ghost" size="sm" to="/contacts" className="-ms-2 self-start">
          <ChevronLeftIcon data-icon="inline-start" className="rtl:rotate-180" />
          <Trans>People</Trans>
        </LinkButton>
      }
      title={
        <span className="flex items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-good/10 text-good">
            <FileSpreadsheetIcon className="size-5" aria-hidden />
          </span>
          <Trans>Import people</Trans>
        </span>
      }
      meta={
        list && !people ? (
          <span>
            <Trans>Into {list.name}</Trans>
          </span>
        ) : undefined
      }
      aside={<Aside list={people ? undefined : list} />}
    >
      <p className="text-sm">
        {people ? (
          <Trans>
            People come in from a CSV file without joining a list, so no consent is asked for. Nobody gets an e-mail.
          </Trans>
        ) : (
          <Trans>
            People come in from a CSV file as subscribers of a list, with the consent they gave. Nobody gets a welcome
            or confirmation e-mail when the import starts.
          </Trans>
        )}
      </p>
      {canManage && !params.get("import") && all.length > 0 && (
        <Where people={people} list={list} onChange={(p) => set({ to: p ? "people" : "", import: "" })} />
      )}
      {!canManage ? (
        <EmptyPage title={<Trans>Only owners and admins can import people</Trans>} />
      ) : people ? (
        <Suspense fallback={<RowSkeletons count={3} />}>
          <ContactImports />
        </Suspense>
      ) : lists.error && !lists.data ? (
        <ErrorAlert error={lists.error} onRetry={() => void lists.refetch()} />
      ) : lists.isPending ? (
        <RowSkeletons count={3} />
      ) : (
        <>
          {many && (
            <div className="flex max-w-md flex-col gap-1.5">
              <span className="text-sm font-medium">
                <Trans>Into which list</Trans>
              </span>
              <PickSelect
                label={t`Into which list`}
                value={list?.id ?? ""}
                placeholder={t`Pick a list`}
                options={all.map((l) => [l.id, l.name])}
                onChange={(id) => set({ list: id, import: "" })}
              />
              <span className="text-xs text-muted-foreground">
                <Plural value={all.length} one="# list" other="# lists" />
              </span>
            </div>
          )}
          {list && (
            <Suspense fallback={<RowSkeletons count={3} />}>
              <Imports key={list.id} list={list} />
            </Suspense>
          )}
        </>
      )}
    </Page>
  )
}
