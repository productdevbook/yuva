import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useNumber } from "@/features/broadcasts/numbers"
import { sameAddress } from "@/features/migrations/mapValues"
import { ManyField } from "@/features/settings/inputs"
import type { Migration } from "@/lib/api"

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function TeamAddresses({
  address,
  suggestions,
  team,
  disabled,
  onTeam,
}: {
  address: string
  suggestions: NonNullable<Migration["team_suggestions"]>
  team: string[]
  disabled: boolean
  onTeam: (team: string[]) => void
}) {
  const { t } = useLingui()
  const num = useNumber()
  const [adding, setAdding] = useState("")
  const isTeam = (a: string) => team.some((x) => sameAddress(x, a))
  const suggested = suggestions.map((s) => s.address)
  return (
    <>
      {suggestions.length > 0 && (
        <ManyField
          id="migration-team"
          list
          label={<Trans>Found in your Sent folders</Trans>}
          hint={
            <Trans>
              Tick the addresses your team writes from, so their mail is not imported as mail from customers.
            </Trans>
          }
          value={suggested.filter(isTeam)}
          disabled={disabled}
          options={suggestions.map((s) => {
            const count = num(s.messages)
            return [
              s.address,
              <span key={s.address} className="flex flex-col font-normal">
                {s.name ? `${s.name} · ${s.address}` : s.address}
                <span className="text-muted-foreground">
                  {s.messages === 1 ? (
                    <Trans>Sent 1 message from this address</Trans>
                  ) : (
                    <Trans>Sent {count} messages from this address</Trans>
                  )}
                </span>
              </span>,
            ] as const
          })}
          onChange={(next) =>
            onTeam([
              ...team.filter((a) => !suggested.some((s) => sameAddress(s, a)) || next.some((s) => sameAddress(s, a))),
              ...next.filter((a) => !isTeam(a)),
            ])
          }
        />
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          const a = adding.trim()
          if (!EMAIL.test(a) || sameAddress(a, address) || isTeam(a)) return
          onTeam([...team, a])
          setAdding("")
        }}
      >
        <Input
          type="email"
          aria-label={t`Another team address`}
          placeholder={t`sales@example.com`}
          disabled={disabled}
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
        />
        <Button type="submit" variant="outline" disabled={disabled || !EMAIL.test(adding.trim())}>
          <Trans>Add</Trans>
        </Button>
      </form>
    </>
  )
}
