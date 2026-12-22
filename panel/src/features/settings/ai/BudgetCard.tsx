import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { SaveCard } from "@/components/SettingsCard"
import { Progress } from "@/components/ui/progress"
import { useAiMutations } from "@/features/settings/ai/queries"
import { PROVIDERS, useAiError, useMoney } from "@/features/settings/ai/text"
import { TextField } from "@/features/settings/inputs"
import type { AiProvider, AiSpending } from "@/lib/api"
import { formatDateTime } from "@/lib/format"

const LEAST = 1
const MOST = 10_000

export const BUDGET_FIELD = "ai-budget"

export function BudgetCard({
  provider,
  budget,
  spending,
}: {
  provider: AiProvider
  budget: number
  spending: AiSpending
}) {
  const { i18n } = useLingui()
  const { exact } = useMoney()
  const errorText = useAiError()
  const { budget: save } = useAiMutations()
  const [draft, setDraft] = useState<string | null>(null)
  const typed = draft ?? String(budget)
  const amount = /^\d+$/.test(typed.trim()) ? Number(typed) : NaN
  const valid = amount >= LEAST && amount <= MOST
  const name = PROVIDERS[provider].name
  const spent = exact(spending.spent_usd)
  const whole = exact(budget)
  const month = new Intl.DateTimeFormat(i18n.locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(spending.month)
  )
  const share = exact(spending.customer_day_limit_usd)
  const today = exact(spending.customer_day_spent_usd)
  const until = spending.customer_rest_until && formatDateTime(spending.customer_rest_until, i18n.locale)
  const least = exact(LEAST)
  const most = exact(MOST)
  return (
    <SaveCard
      title={<Trans>Monthly budget</Trans>}
      text={<Trans>No request starts that could pass it. A month is a calendar month in UTC.</Trans>}
      note={<Trans>This is Yuva’s own count from the list prices; the invoice of {name} is what you pay.</Trans>}
      changed={typed.trim() !== String(budget)}
      ready={valid}
      saving={save.isPending}
      error={errorText(save.error)}
      onCancel={() => {
        save.reset()
        setDraft(null)
      }}
      onSave={() => save.mutate(amount, { onSuccess: () => setDraft((now) => (now === draft ? null : now)) })}
    >
      <div className="max-w-48">
        <TextField
          id={BUDGET_FIELD}
          label={<Trans>US dollars a month</Trans>}
          prefix="$"
          inputMode="numeric"
          maxLength={5}
          error={
            !valid && (
              <Trans>
                Enter whole dollars from {least} to {most}.
              </Trans>
            )
          }
          value={typed}
          onChange={setDraft}
        />
      </div>
      <div className="flex flex-col gap-1.5 text-[13px]">
        <p id="ai-spent">
          <Trans>
            {spent} of {whole} spent in {month}
          </Trans>
        </p>
        <Progress aria-labelledby="ai-spent" value={Math.min(100, (spending.spent_usd / budget) * 100)} />
        <p className="text-muted-foreground">
          {until ? (
            <Trans>
              Customers’ messages used up today’s share of {share}, so they get no AI answer until {until}. What members
              start goes on.
            </Trans>
          ) : (
            <Trans>
              Customers’ messages may use a fifth of it, {share}, in one day; {today} is used today.
            </Trans>
          )}
        </p>
        <Link to="/reports/ai" className="self-start text-primary hover:underline">
          <Trans>See the report</Trans>
        </Link>
      </div>
    </SaveCard>
  )
}
