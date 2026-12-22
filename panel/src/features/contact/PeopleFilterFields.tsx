import { Trans, useLingui } from "@lingui/react/macro"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PickSelect } from "@/components/PickSelect"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import type { Directory } from "@/features/contact/directory"
import { useFilterNames } from "@/features/contact/filterNames"
import { PeopleFieldFilter, PickAttribute } from "@/features/contact/PeopleFieldFilter"
import { TagChip } from "@/features/contact/TagChips"
import { ManyField } from "@/features/settings/inputs"
import { byPosition } from "@/features/fields/value"
import { useContactTags, useCustomFields } from "@/lib/workspace"

const MAX_TAGS = 10

function TagsField({ ids, onChange }: { ids: string[]; onChange: (ids: string[]) => void }) {
  const { t } = useLingui()
  const tags = useContactTags()
  if (tags.isPending) return <Skeleton className="h-8 w-full" />
  if (!tags.data) return <ErrorAlert error={tags.error} onRetry={() => void tags.refetch()} />
  return (
    <ManyField
      list
      id="people-tag"
      label={<Trans>People tags</Trans>}
      hint={tags.data.length > 0 ? t`People with every tag you pick, at most ${MAX_TAGS}` : t`No tags yet`}
      value={ids}
      options={tags.data.map((x) => [x.id, <TagChip key={x.id} tag={x} />])}
      onChange={(next) => next.length <= MAX_TAGS && onChange(next)}
    />
  )
}

export function PeopleFilterFields({ directory }: { directory: Directory }) {
  const { t } = useLingui()
  const names = useFilterNames()
  const { value, set, plans, countries, recent, tab, matching } = directory
  const custom = useCustomFields("contact")
  const fields = custom.data?.toSorted(byPosition) ?? []
  return (
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="people-order">
          <Trans>Order</Trans>
        </FieldLabel>
        <PickSelect
          id="people-order"
          value={recent ? "last_seen" : "created"}
          options={[
            ["created", t`Newest first`],
            ["last_seen", t`Last seen first`],
          ]}
          onChange={(v) => set({ sort: v === "last_seen" ? v : "", ...(tab === "recent" ? { tab: "" } : {}) })}
        />
      </Field>
      {(
        [
          ["plan", plans],
          ["country", countries],
        ] as const
      ).map(
        ([key, options]) =>
          options.length > 0 &&
          !fields.some((f) => f.key === key) && (
            <Field key={key}>
              <FieldLabel htmlFor={`people-${key}`}>{names[key]}</FieldLabel>
              <PickAttribute
                id={`people-${key}`}
                value={value(`attribute.${key}`)}
                options={options.map((o) => [o, o])}
                onChange={(v) => set({ [`attribute.${key}`]: v })}
              />
            </Field>
          )
      )}
      {custom.isPending && <Skeleton className="h-8 w-full" />}
      {!custom.data && <ErrorAlert error={custom.error} onRetry={() => void custom.refetch()} />}
      {fields.map((f) => (
        <PeopleFieldFilter key={f.id} field={f} directory={directory} />
      ))}
      <TagsField ids={matching.tag_id ?? []} onChange={(ids) => set({ tag_id: ids.join(",") })} />
      {(["open", "blocked", "undeliverable"] as const).map((key) => (
        <Field key={key} orientation="horizontal">
          <Checkbox
            id={`people-${key}`}
            checked={value(key) === "1"}
            onCheckedChange={(on) => set({ [key]: on ? "1" : "" })}
          />
          <FieldLabel htmlFor={`people-${key}`}>{names[key]}</FieldLabel>
        </Field>
      ))}
    </FieldGroup>
  )
}
