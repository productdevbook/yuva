import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import { Dot, KeyValues } from "@/components/SettingsBlocks"
import { AttentionCard, Card, DangerCard } from "@/components/SettingsCard"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { BudgetCard, BUDGET_FIELD } from "@/features/settings/ai/BudgetCard"
import { drafts } from "@/features/settings/ai/changes"
import { KeyForm } from "@/features/settings/ai/KeyForm"
import { useAgents, useAiMutations } from "@/features/settings/ai/queries"
import { PROVIDERS, useAiError, useMoney } from "@/features/settings/ai/text"
import { TypedConfirm } from "@/features/settings/TypedConfirm"
import type { Ai, AiConnection, AiSpending } from "@/lib/api"
import { formatDate, formatDateTime } from "@/lib/format"
import { useSession } from "@/lib/session"
import { memberName, useChannelMap, useMemberMap } from "@/lib/workspace"

function useFailure(connection: AiConnection) {
  const { t } = useLingui()
  const { name } = PROVIDERS[connection.provider]
  switch (connection.last_error) {
    case "credit":
      return {
        title: t`The ${name} account has no credit or reached its spend limit`,
        text: t`The AI agent has stopped. Add credit or raise the limit at ${name}, then test the key.`,
      }
    case "model":
      return {
        title: t`The key has no access to the model it needs`,
        text: t`The AI agent has stopped. Give the key access at ${name}, then test it, or replace the key.`,
      }
    default:
      return {
        title: t`${name} refuses the key`,
        text: t`The AI agent has stopped. Replace the key, or test it again if you repaired it at ${name}.`,
      }
  }
}

function TestButton({ test }: { test: ReturnType<typeof useAiMutations>["test"] }) {
  return (
    <Button size="sm" variant="outline" disabled={test.isPending} onClick={() => test.mutate()}>
      {test.isPending && <Spinner data-icon="inline-start" />}
      <Trans>Test connection</Trans>
    </Button>
  )
}

function BudgetAttention({ spending }: { spending: AiSpending }) {
  const { i18n } = useLingui()
  const { exact } = useMoney()
  if (spending.state === "ok") return null
  const spent = exact(spending.spent_usd)
  const start = new Date(spending.month)
  const next = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1))
  const day = new Intl.DateTimeFormat(i18n.locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(next)
  const stopped = spending.state === "spent"
  return (
    <AttentionCard
      tone={stopped ? "bad" : "warn"}
      title={
        stopped ? <Trans>This month’s budget is spent</Trans> : <Trans>Over 80% of this month’s budget is spent</Trans>
      }
      text={
        stopped ? (
          <Trans>The AI agent has stopped until {day}. Raise the budget to let it go on at once.</Trans>
        ) : (
          <Trans>
            {spent} so far. When the budget is spent, the AI agent stops until {day}.
          </Trans>
        )
      }
      action={
        <Button size="sm" variant="outline" onClick={() => document.getElementById(BUDGET_FIELD)?.focus()}>
          <Trans>Change the budget</Trans>
        </Button>
      }
    />
  )
}

function RemoveDialog({ name, onClose }: { name: string; onClose: () => void }) {
  const { remove } = useAiMutations()
  const errorText = useAiError()
  const channels = useChannelMap()
  const stopping = useAgents().flatMap(({ inbox, ai }) =>
    (ai?.channels ?? [])
      .filter((ch) => drafts(ai?.channels ?? [], ch.channel_id))
      .map((ch) => ({ id: ch.channel_id, inbox: inbox.name, channel: channels.get(ch.channel_id)?.name }))
  )
  return (
    <TypedConfirm
      title={<Trans>Remove the {name} key?</Trans>}
      description={
        <Trans>
          The key and the budget are deleted at once. The agents’ settings and texts stay for when you connect again.
        </Trans>
      }
      label={<Trans>Type {name} to confirm</Trans>}
      expected={name}
      confirm={<Trans>Remove key</Trans>}
      busy={remove.isPending}
      error={errorText(remove.error)}
      onConfirm={() => remove.mutate()}
      onClose={onClose}
    >
      {stopping.length > 0 && (
        <div className="flex flex-col gap-1 text-sm">
          <p className="font-medium">
            <Trans>The AI agent stops in</Trans>
          </p>
          <ul className="max-h-40 list-disc overflow-y-auto ps-5 text-muted-foreground">
            {stopping.map(({ id, inbox, channel }) => (
              <li key={id}>
                <bdi>{inbox}</bdi>
                {channel && (
                  <>
                    {" · "}
                    <bdi>{channel}</bdi>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </TypedConfirm>
  )
}

export function Connected({ ai, connection }: { ai: Ai; connection: AiConnection }) {
  const { t, i18n } = useLingui()
  const { canManage } = useSession()
  const { test } = useAiMutations()
  const errorText = useAiError()
  const failure = useFailure(connection)
  const member = useMemberMap().get(connection.connected_by_member_id ?? "")
  const [replacing, setReplacing] = useState(false)
  const [removing, setRemoving] = useState(false)
  const { name } = PROVIDERS[connection.provider]
  const failing = connection.state === "failing"
  const { region = "global", key_hint: hint } = connection
  const regions = { global: t`Worldwide`, us: t`United States`, eu: t`European Union` }
  const since = formatDate(connection.connected_at, i18n.locale)
  const who = member && memberName(member)
  const choices = connection.models.map((m) => (m === "economy" ? t`Economy` : t`Stronger`))
  const rows: [React.ReactNode, React.ReactNode][] = [
    [
      t`Connected`,
      who ? (
        <Trans key="since">
          {since} by {who}
        </Trans>
      ) : (
        since
      ),
    ],
    [t`Last checked`, formatDateTime(connection.checked_at, i18n.locale)],
    [t`Model`, choices.join(", ")],
  ]
  if (connection.provider === "openai") rows.unshift([t`Region`, regions[region]])
  if (hint)
    rows.unshift([
      t`API key`,
      <span key="hint" className="font-mono" dir="ltr">
        …{hint}
      </span>,
    ])
  const replace = (
    <Button size="sm" variant={failing ? "default" : "outline"} onClick={() => setReplacing(true)}>
      <Trans>Replace the API key</Trans>
    </Button>
  )
  return (
    <>
      {failing && (
        <AttentionCard
          tone="bad"
          title={failure.title}
          text={canManage ? failure.text : undefined}
          note={canManage && <Trans>Yuva also tests it by itself every 30 minutes for 3 days.</Trans>}
          action={
            canManage && (
              <>
                <TestButton test={test} />
                {!replacing && replace}
              </>
            )
          }
        />
      )}
      {ai.spending && <BudgetAttention spending={ai.spending} />}
      <Card
        title={name}
        badge={
          failing ? (
            <Dot tone="late">
              <Trans>Not working</Trans>
            </Dot>
          ) : (
            <Dot tone="good">
              <Trans>Connected</Trans>
            </Dot>
          )
        }
        foot={
          canManage ? (
            <>
              {test.error ? (
                <p role="alert" className="text-destructive">
                  {errorText(test.error)}
                </p>
              ) : test.isSuccess && !failing ? (
                <p role="status" className="font-medium text-good">
                  <Trans>The key works.</Trans>
                </p>
              ) : (
                <p />
              )}
              {!failing && (
                <>
                  <TestButton test={test} />
                  {!replacing && replace}
                </>
              )}
            </>
          ) : (
            <p>
              <Trans>Owners and admins change this setting.</Trans>
            </p>
          )
        }
      >
        <KeyValues rows={rows} />
      </Card>
      {replacing && <KeyForm connection={connection} onDone={() => setReplacing(false)} />}
      {ai.spending && ai.monthly_budget_usd !== undefined && (
        <BudgetCard provider={connection.provider} budget={ai.monthly_budget_usd} spending={ai.spending} />
      )}
      {canManage && (
        <DangerCard
          title={<Trans>Remove key</Trans>}
          text={<Trans>The AI agent stops in every inbox. You can connect a key again later.</Trans>}
          action={
            <Button size="sm" variant="destructive" onClick={() => setRemoving(true)}>
              <Trans>Remove…</Trans>
            </Button>
          }
        />
      )}
      {removing && <RemoveDialog name={name} onClose={() => setRemoving(false)} />}
    </>
  )
}
