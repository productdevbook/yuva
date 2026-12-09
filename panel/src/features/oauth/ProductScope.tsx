import { Trans, useLingui } from "@lingui/react/macro"
import { InfoIcon } from "lucide-react"

import { ProductMark } from "@/components/ProductMark"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Checkbox } from "@/components/ui/checkbox"
import type { ApiKeyScope, Inbox } from "@/lib/api"
import type { components } from "@/lib/schema.gen"

type Choice = components["schemas"]["OAuthInboxChoice"]

export const MANAGER_SCOPES: ApiKeyScope[] = [
  "inboxes:manage",
  "webhooks:manage",
  "workspace:manage",
  "migrations:manage",
  "analytics:manage",
  "audit:read",
  "integrations:manage",
  "fields:manage",
  "automations:manage",
]

export const isManagerScope = (s: ApiKeyScope) => MANAGER_SCOPES.includes(s)

const mark = (c: Choice) => ({ id: c.id, name: c.name, branding: {} }) as unknown as Inbox

const row = "flex min-h-10 items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted/60"

export function ProductScope({
  inboxes,
  value,
  onChange,
  manager,
}: {
  inboxes: Choice[]
  value: string[] | null
  onChange: (next: string[] | null) => void
  manager: boolean
}) {
  const { t } = useLingui()
  if (inboxes.length === 0) return null
  if (manager)
    return (
      <p className="flex items-start gap-2 rounded-lg border bg-band px-3 py-2.5 text-sm text-muted-foreground">
        <InfoIcon className="mt-0.5 size-4 shrink-0" />
        <Trans>
          This app asks to manage the workspace, so it cannot be limited to some products: it sees every product you
          see.
        </Trans>
      </p>
    )
  const only = value !== null
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">
        <Trans>Products</Trans>
      </legend>
      <RadioGroup
        value={only ? "only" : "all"}
        onValueChange={(v) => onChange(v === "only" ? (value ?? []) : null)}
        aria-label={t`Products`}
        className="gap-0"
      >
        <label className={row}>
          <RadioGroupItem value="all" />
          <Trans>All products</Trans>
        </label>
        <label className={row}>
          <RadioGroupItem value="only" />
          <Trans>Only these products</Trans>
        </label>
      </RadioGroup>
      {only && (
        <ul className="ms-6 flex flex-col">
          {inboxes.map((c) => {
            const on = value.includes(c.id)
            return (
              <li key={c.id}>
                <label className={row}>
                  <Checkbox
                    checked={on}
                    onCheckedChange={(next) =>
                      onChange(next === true ? [...value, c.id] : value.filter((x) => x !== c.id))
                    }
                  />
                  <ProductMark inbox={mark(c)} size="sm" />
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                  {c.personal && (
                    <span className="shrink-0 text-xs text-muted-foreground">
                      <Trans>your personal mailbox</Trans>
                    </span>
                  )}
                </label>
              </li>
            )
          })}
        </ul>
      )}
      {only && value.length === 0 && (
        <p className="text-sm text-muted-foreground">
          <Trans>Tick at least one product, or choose All products.</Trans>
        </p>
      )}
      {only && (
        <p className="text-sm text-muted-foreground">
          <Trans>
            The app sees only conversations and people of the ticked products, and cannot manage the workspace.
          </Trans>
        </p>
      )}
    </fieldset>
  )
}
