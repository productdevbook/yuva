import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon, XIcon } from "lucide-react"

import { Choices } from "@/components/Choices"
import { IconButton } from "@/components/IconButton"
import { PickSelect } from "@/components/PickSelect"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { useDesigner } from "@/features/designs/designer/context"
import { UrlField } from "@/features/designs/designer/controls"
import type { BlockOf } from "@/features/designs/doc"
import { NETWORKS, useNetworkNames } from "@/features/designs/text"
import type { EmailSocialNetwork } from "@/lib/api"

export function SocialFields({ block }: { block: BlockOf<"social"> }) {
  const { t } = useLingui()
  const { update } = useDesigner()
  const names = useNetworkNames()
  const { items, style = "icons" } = block
  const setItem = (i: number, patch: Partial<(typeof items)[number]>) =>
    update(block.id, { items: items.map((it, j) => (j === i ? { ...it, ...patch } : it)) }, `item${i}`)
  return (
    <>
      <ul className="flex flex-col gap-5">
        {items.map((it, i) => (
          <li key={i} className="flex flex-col gap-2">
            <div className="flex items-center gap-1">
              <PickSelect
                label={t`Network`}
                value={it.network}
                options={NETWORKS.map((n) => [n, names[n]])}
                onChange={(n) => setItem(i, { network: n as EmailSocialNetwork })}
              />
              <IconButton
                label={t`Remove`}
                disabled={items.length === 1}
                onClick={() => update(block.id, { items: items.filter((_, j) => j !== i) })}
              >
                <XIcon />
              </IconButton>
            </div>
            <UrlField
              label={<Trans>Address</Trans>}
              value={it.url}
              required
              onChange={(url) => url && setItem(i, { url })}
            />
          </li>
        ))}
      </ul>
      <Button
        variant="outline"
        size="sm"
        disabled={items.length >= 10}
        onClick={() => update(block.id, { items: [...items, { network: "website", url: "https://example.com" }] })}
      >
        <PlusIcon data-icon="inline-start" />
        <Trans>Add a link</Trans>
      </Button>
      <Field>
        <FieldLabel>
          <Trans>Show as</Trans>
        </FieldLabel>
        <Choices
          size="sm"
          label={t`Show as`}
          value={style}
          options={[
            ["icons", t`Icons`],
            ["text", t`Text`],
          ]}
          onChange={(v) => update(block.id, { style: v })}
        />
      </Field>
      {style === "icons" && (
        <Field>
          <FieldLabel>
            <Trans>Icon colour</Trans>
          </FieldLabel>
          <Choices
            size="sm"
            label={t`Icon colour`}
            value={block.color ?? "dark"}
            options={[
              ["dark", t`Dark`],
              ["light", t`Light`],
              ["brand", t`Brand`],
            ]}
            onChange={(v) => update(block.id, { color: v })}
          />
        </Field>
      )}
    </>
  )
}
