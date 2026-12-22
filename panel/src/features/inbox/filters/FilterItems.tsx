import { Trans, useLingui } from "@lingui/react/macro"
import { useRouter } from "@hamur/adapter-react"

import {
  DropdownMenuCheckboxItem,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import type { InboxAddress } from "@/features/inbox/address"
import { useChoices, type Choice } from "@/features/inbox/filters/useChoices"

const OPERATORS = ["from:", "to:", "subject:", "has:attachment", "before:", "after:"]

function SeveralItems({ c, address }: { c: Choice; address: InboxAddress }) {
  const { navigate } = useRouter()
  const picked = address.params.get(c.key)?.split(",").filter(Boolean) ?? []
  const toggle = (value: string) => {
    const next = c.options.map(([v]) => v).filter((v) => picked.includes(v) !== (v === value))
    void navigate(address.href({ [c.key]: next.join(",") || undefined }))
  }
  return (
    <>
      <DropdownMenuCheckboxItem
        closeOnClick
        checked={picked.length === 0}
        onCheckedChange={() => void navigate(address.href({ [c.key]: undefined }))}
      >
        <Trans>All</Trans>
      </DropdownMenuCheckboxItem>
      {c.options.map(([value, label]) => (
        <DropdownMenuCheckboxItem key={value} checked={picked.includes(value)} onCheckedChange={() => toggle(value)}>
          <span className="truncate">{label}</span>
        </DropdownMenuCheckboxItem>
      ))}
    </>
  )
}

function ChoiceItems({ c, address }: { c: Choice; address: InboxAddress }) {
  const { navigate } = useRouter()
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>{c.label}</DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="max-h-80 w-52 overflow-y-auto">
        {c.several ? (
          <SeveralItems c={c} address={address} />
        ) : (
          <DropdownMenuRadioGroup
            value={address.params.get(c.key) ?? ""}
            onValueChange={(v) => void navigate(address.href({ [c.key]: v || undefined }))}
          >
            <DropdownMenuRadioItem closeOnClick value="">
              <Trans>All</Trans>
            </DropdownMenuRadioItem>
            {c.options.map(([value, label]) => (
              <DropdownMenuRadioItem closeOnClick key={value} value={value}>
                <span className="truncate">{label}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        )}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}

export function FilterItems({ address, onType }: { address: InboxAddress; onType: (c: Choice) => void }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const choices = useChoices(address)
  const { href, q } = address
  const search = (operator: string) => {
    void navigate(href({ q: `${q} ${operator}`.trim() }))
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>("[name=inbox-search]")?.focus())
  }
  const texts: Record<string, string> = {
    "from:": t`sender address or name`,
    "to:": t`recipient address`,
    "subject:": t`words in the subject`,
    "has:attachment": t`has an attachment`,
    "before:": t`sent before a day`,
    "after:": t`sent on or after a day`,
  }
  return (
    <>
      {choices.map((c) =>
        c.input ? (
          <DropdownMenuItem key={c.key} onClick={() => onType(c)}>
            <span className="truncate">{c.label}…</span>
          </DropdownMenuItem>
        ) : (
          <ChoiceItems key={c.key} c={c} address={address} />
        )
      )}
      <DropdownMenuSeparator />
      <DropdownMenuSub>
        <DropdownMenuSubTrigger>
          <Trans>Search by</Trans>
        </DropdownMenuSubTrigger>
        <DropdownMenuSubContent className="w-72">
          {OPERATORS.map((o) => (
            <DropdownMenuItem key={o} onClick={() => search(o)}>
              <span className="font-medium">{o}</span>
              <span className="truncate text-muted-foreground">{texts[o]}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuSubContent>
      </DropdownMenuSub>
    </>
  )
}
