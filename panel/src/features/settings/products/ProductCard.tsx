import { FactsCard, type FactRow } from "@/components/FactsCard"
import { SaveCard } from "@/components/SettingsCard"
import { changes, draftOf, problems, type ProductDraft } from "@/features/settings/products/draft"
import { useSaveInbox } from "@/features/settings/products/inboxQueries"
import type { Inbox } from "@/lib/api"

type Key = keyof ProductDraft
type Problem = keyof ReturnType<typeof problems>

const PROBLEM_KEYS: Record<Problem, Key> = {
  name: "name",
  slug: "slug",
  zone: "zone",
  greeting: "greeting",
  greetings: "greetings",
  categories: "categories",
  cap: "assignCap",
  week: "week",
}

function pick(d: ProductDraft, keys: Key[]): Partial<ProductDraft> {
  return Object.fromEntries(keys.map((k) => [k, d[k]]))
}

export type CardDraft = {
  d: ProductDraft
  setD: React.Dispatch<React.SetStateAction<ProductDraft>>
  inbox: Inbox
  locked: boolean
}

export function ProductCard({
  draft: { d, setD, inbox, locked },
  keys,
  id,
  title,
  text,
  note,
  preview,
  after,
  atField,
  facts,
  children,
}: {
  draft: CardDraft
  keys: Key[]
  id?: string
  title: React.ReactNode
  text?: React.ReactNode
  note?: React.ReactNode
  preview?: React.ReactNode
  after?: React.ReactNode
  atField?: (error: unknown) => boolean
  facts: FactRow[]
  children: React.ReactNode | ((error: unknown) => React.ReactNode)
}) {
  const save = useSaveInbox(inbox)
  const base = draftOf(inbox)
  const mine = { ...base, ...pick(d, keys) }
  const body = changes(inbox, mine)
  const placed = !!save.error && !!atField?.(save.error)
  const current = placed && JSON.stringify(save.variables) === JSON.stringify(body)
  const bad = problems(mine)
  const ready = !(Object.keys(bad) as Problem[]).some((p) => bad[p] && keys.includes(PROBLEM_KEYS[p]))
  if (locked) return <FactsCard title={title} text={text} rows={facts} preview={preview} />
  return (
    <SaveCard
      id={id}
      title={title}
      text={text}
      note={note}
      changed={Object.keys(body).length > 0}
      ready={ready}
      saving={save.isPending}
      error={placed ? null : save.error}
      preview={preview}
      after={after}
      onCancel={() => {
        save.reset()
        setD((x) => ({ ...x, ...pick(base, keys) }))
      }}
      onSave={() =>
        save.mutate(body, {
          onSuccess: (saved) => setD((x) => ({ ...x, ...pick(draftOf(saved), keys) })),
        })
      }
    >
      {typeof children === "function" ? children(current ? save.error : null) : children}
    </SaveCard>
  )
}
