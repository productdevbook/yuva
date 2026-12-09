import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { ArrowLeftIcon, ArrowLeftRightIcon, CheckIcon, EqualIcon, PlusIcon } from "lucide-react"

import { IconButton } from "@/components/IconButton"
import { PersonAvatar } from "@/components/PersonAvatar"
import { Badge } from "@/components/ui/badge"
import { useMergeRows, type Mark, type ValueRow } from "@/features/contact/merge/rows"
import { usePersonName } from "@/features/contact/name"
import type { Contact } from "@/lib/api"
import { cn } from "@/lib/utils"

const grid =
  "grid grid-cols-[minmax(0,1fr)_1.5rem_minmax(0,1fr)] gap-x-3 md:grid-cols-[7rem_minmax(0,1fr)_2rem_minmax(0,1fr)]"

const MARKS: Record<Mark, React.ReactNode> = {
  same: <EqualIcon />,
  add: <PlusIcon className="text-good" />,
  keep: <CheckIcon />,
  take: <ArrowLeftIcon className="text-good rtl:rotate-180" />,
  empty: null,
}

function Values({ values, struck, mono }: { values: string[]; struck?: boolean; mono?: boolean }) {
  if (values.length === 0)
    return (
      <span className="text-muted-foreground">
        <Trans>Empty</Trans>
      </span>
    )
  return (
    <span className={cn("flex min-w-0 flex-col", struck && "text-muted-foreground line-through", mono && "font-mono")}>
      {values.map((v) => (
        <span key={v} className="wrap-anywhere" dir="auto">
          {v}
        </span>
      ))}
    </span>
  )
}

type Choice = { prefer: Set<string>; onPick: (key: string, theirs: boolean) => void }

function Pick({ row, theirs, choice }: { row: ValueRow; theirs: boolean; choice: Choice }) {
  const { t } = useLingui()
  const taken = choice.prefer.has(row.pick!) === theirs
  const values = theirs ? row.gone : row.keep
  return (
    <label
      className={cn(
        "-mx-2 -my-1 flex min-w-0 cursor-pointer items-start gap-2 rounded-md px-2 py-1 has-focus-visible:ring-2 has-focus-visible:ring-ring",
        taken && "bg-primary/5"
      )}
    >
      <input
        type="radio"
        name={`merge-${row.key}`}
        checked={taken}
        onChange={() => choice.onPick(row.pick!, theirs)}
        className="mt-1 size-4 shrink-0 accent-primary"
        aria-label={t`Keep ${values[0]} for ${row.label}`}
      />
      <span className="flex min-w-0 flex-col gap-0.5">
        <Values values={values} struck={!taken} mono={row.mono} />
        {taken && (
          <span className="text-xs text-muted-foreground">
            {theirs ? <Trans>your choice</Trans> : <Trans>the value that stays</Trans>}
          </span>
        )}
      </span>
    </label>
  )
}

function Row({ row, choice }: { row: ValueRow; choice: Choice }) {
  const added = row.gone.filter((v) => !row.keep.includes(v))
  const label = <span className="col-span-3 pb-1 text-muted-foreground md:col-span-1 md:pb-0">{row.label}</span>
  if (row.pick)
    return (
      <div className={cn(grid, "items-start border-t px-4 py-3 text-sm")}>
        {label}
        <Pick row={row} theirs={false} choice={choice} />
        <span
          aria-hidden
          className="grid size-6 place-items-center rounded-full bg-muted text-muted-foreground [&_svg]:size-3.5"
        >
          <CheckIcon />
        </span>
        <Pick row={row} theirs choice={choice} />
      </div>
    )
  return (
    <div className={cn(grid, "items-start border-t px-4 py-3 text-sm")}>
      {label}
      <span className="flex min-w-0 flex-col gap-0.5">
        <Values values={row.keep} mono={row.mono} />
        {row.mark === "take" && (
          <span className="text-xs text-muted-foreground">
            <Trans>filled in from the other</Trans>
          </span>
        )}
      </span>
      <span
        aria-hidden
        className="grid size-6 place-items-center rounded-full bg-muted text-muted-foreground empty:invisible [&_svg]:size-3.5"
      >
        {MARKS[row.mark]}
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <Values values={row.mark === "add" ? added : row.gone} mono={row.mono} />
        {row.mark === "add" && (
          <span className="text-xs text-muted-foreground">
            <Trans>added</Trans>
          </span>
        )}
      </span>
    </div>
  )
}

function Head({ contact, keep }: { contact: Contact; keep: boolean }) {
  const name = usePersonName()(contact)
  const conversations = contact.activity?.conversations ?? 0
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-2">
      <PersonAvatar name={name} size="sm" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-medium" dir="auto">
          {name}
        </span>
        <span className="truncate text-xs text-muted-foreground">
          {contact.inboxes[0]?.name && `${contact.inboxes[0].name} · `}
          <Plural value={conversations} one="# conversation" other="# conversations" />
        </span>
      </span>
      {keep ? (
        <Badge variant="outline" className="text-good">
          <Trans>Stays</Trans>
        </Badge>
      ) : (
        <Badge variant="destructive">
          <Trans>Deleted</Trans>
        </Badge>
      )}
    </span>
  )
}

function Group({ title, rows, choice }: { title?: React.ReactNode; rows: ValueRow[]; choice: Choice }) {
  if (rows.length === 0) return null
  return (
    <>
      {title && <h3 className="border-t bg-band px-4 py-2 text-xs font-medium text-muted-foreground">{title}</h3>}
      {rows.map((r) => (
        <Row key={r.key} row={r} choice={choice} />
      ))}
    </>
  )
}

export function MergeValues({
  keep,
  gone,
  onSwap,
  prefer,
  onPick,
}: {
  keep: Contact
  gone: Contact
  onSwap: () => void
  prefer: Set<string>
  onPick: (key: string, theirs: boolean) => void
}) {
  const { t } = useLingui()
  const choice = { prefer, onPick }
  const { common, conflicts, single, struck } = useMergeRows(keep, gone)
  return (
    <section className="overflow-hidden rounded-lg border">
      <div className="flex flex-col gap-1 px-4 py-3">
        <h2 className="font-medium">
          <Trans>Values</Trans>
        </h2>
        <p className="text-sm text-muted-foreground">
          <Trans>
            The value of the entry that stays is kept; empty fields are filled from the other one. Addresses and ids are
            brought together, so nothing is lost. Where a field differs, you can pick the other value.
          </Trans>
        </p>
      </div>
      <div className={cn(grid, "items-center border-t bg-band px-4 py-3")}>
        <span className="hidden md:block" />
        <Head contact={keep} keep />
        <IconButton label={t`Swap which one stays`} onClick={onSwap} className="-mx-1">
          <ArrowLeftRightIcon />
        </IconButton>
        <Head contact={gone} keep={false} />
      </div>
      <Group rows={common} choice={choice} />
      <Group title={<Trans>Fields that differ</Trans>} rows={conflicts} choice={choice} />
      <Group title={<Trans>Only in one of them</Trans>} rows={single} choice={choice} />
      {struck > 0 && (
        <p className="border-t bg-band px-4 py-2.5 text-xs text-muted-foreground">
          <Trans>Struck-out values are not taken over.</Trans>
        </p>
      )}
    </section>
  )
}
