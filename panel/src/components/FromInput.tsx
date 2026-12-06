import { useLingui } from "@lingui/react/macro"
import { useId } from "react"

import { PickSelect } from "@/components/PickSelect"
import { FieldError } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import type { Channel, MemberAddress } from "@/lib/api"
import type { FromProblem } from "@/lib/senders"

export function FromSelect({
  id,
  channel,
  senders,
  value,
  onChange,
}: {
  id?: string
  channel?: Channel
  senders: MemberAddress[]
  value: string
  onChange: (address: string) => void
}) {
  const { t } = useLingui()
  const own = channel?.email?.from_address ?? channel?.email?.address ?? t`The inbox address`
  return (
    <PickSelect
      id={id}
      label={t`Send from`}
      value={senders.some((a) => a.address === value) ? value : "channel"}
      options={[["channel", own], ...senders.map((a): [string, string] => [a.address, a.address])]}
      onChange={(v) => onChange(v === "channel" ? "" : v)}
    />
  )
}

export function FromInput({
  id,
  domain,
  value,
  onChange,
  placeholder,
  suggestions,
  problem,
  missing,
  error,
}: {
  id?: string
  domain: string
  value: string
  onChange: (address: string) => void
  placeholder?: string
  suggestions: string[]
  problem?: FromProblem
  missing?: boolean
  error?: string
}) {
  const { t } = useLingui()
  const list = useId()
  const shown =
    problem === "invalid" ? t`Enter a valid e-mail address.` : problem || missing ? t`Use an address on ${domain}.` : ""
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <Input
        id={id}
        type="email"
        autoComplete="off"
        spellCheck={false}
        value={value}
        placeholder={placeholder ?? t`name@${domain}`}
        list={list}
        aria-label={t`Send from`}
        aria-invalid={!!error || !!problem || undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      <datalist id={list}>
        {suggestions.map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>
      {(error || shown) && <FieldError>{error ?? shown}</FieldError>}
    </div>
  )
}
