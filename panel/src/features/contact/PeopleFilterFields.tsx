import { Trans, useLingui } from "@lingui/react/macro"

import { PickSelect } from "@/components/PickSelect"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import type { Directory } from "@/features/contact/directory"
import { useFilterNames } from "@/features/contact/filterNames"

const ANY = "any"

export function PeopleFilterFields({ directory }: { directory: Directory }) {
  const { t } = useLingui()
  const names = useFilterNames()
  const { value, set, plans, countries, recent, tab } = directory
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
          options.length > 0 && (
            <Field key={key}>
              <FieldLabel htmlFor={`people-${key}`}>{names[key]}</FieldLabel>
              <PickSelect
                id={`people-${key}`}
                value={value(`attribute.${key}`) || ANY}
                options={[[ANY, t`Any`], ...options.map((o): [string, string] => [o, o])]}
                onChange={(v) => set({ [`attribute.${key}`]: v === ANY ? "" : v })}
              />
            </Field>
          )
      )}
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
