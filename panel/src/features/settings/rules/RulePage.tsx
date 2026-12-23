import { Trans, useLingui } from "@lingui/react/macro"
import { WorkflowIcon } from "lucide-react"
import { Fragment, useEffect } from "react"
import { useRoute, useRouter } from "@hamur/adapter-react"

import { Card, CardBody, CardStack, DangerCard, SaveCard } from "@/components/SettingsCard"
import { ConfirmButton } from "@/components/SettingsBlocks"
import { Badge } from "@/components/ui/badge"
import { TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { Note } from "@/features/settings/Note"
import { useChange } from "@/features/settings/queries"
import { isComplete, toBody } from "@/features/settings/rules/draft"
import { isPersonal } from "@/features/settings/rules/mail"
import { useAutomationRules } from "@/features/settings/rules/queries"
import { useRuleError } from "@/features/settings/rules/ruleError"
import { ActionFields, ConditionFields, useRuleInbox, WhenFields } from "@/features/settings/rules/RuleParts"
import { RunsCard } from "@/features/settings/rules/RunsCard"
import { useAutomationText } from "@/features/settings/rules/text"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap, type AutomationRule } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { formatDate } from "@/lib/format"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { LastRun } from "@/features/settings/rules/RunFigures"
import { canTry, TryPast } from "@/features/settings/rules/TryPast"
import {
  useDraft,
  NameCard,
  WhenCard,
  ConditionsCard,
  ActionsCard,
  EnabledCard,
} from "@/features/settings/rules/RuleCards"

const LIST = "/settings/automation"

function Summary({ rule }: { rule: AutomationRule }) {
  const { i18n } = useLingui()
  const text = useAutomationText()
  const inbox = useRuleInbox(rule.inbox_id ?? "")
  const list = (items: string[]) => new Intl.ListFormat(i18n.locale).format(items)
  const rows: [React.ReactNode, string][] = [
    [
      <Fragment key="when">
        <Trans>When</Trans>
      </Fragment>,
      [text.trigger[rule.trigger], inbox?.name].filter(Boolean).join(" · "),
    ],
    [
      <Fragment key="if">
        <Trans>If</Trans>
      </Fragment>,
      list(rule.conditions.map((c) => `${text.field[c.field]} ${text.operator[c.operator]}`)),
    ],
    [
      <Fragment key="then">
        <Trans>Then</Trans>
      </Fragment>,
      list(rule.actions.map((a) => text.action[a.type])),
    ],
  ]
  return (
    <Card bare>
      <CardBody>
        <dl className="grid grid-cols-[5rem_1fr] gap-x-3 gap-y-1.5 text-sm">
          {rows
            .filter(([, v]) => v)
            .map(([k, v], n) => (
              <div key={n} className="contents">
                <dt className="text-muted-foreground">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
        </dl>
        <LastRun rule={rule} />
      </CardBody>
    </Card>
  )
}

function Editor({ rule, place }: { rule: AutomationRule; place: number }) {
  const { t, i18n } = useLingui()
  const { replace } = useRouter()
  const { workspaceId: ws } = useSession()
  const [ask, dialog] = useConfirm()
  const remove = useChange(
    () =>
      unwrap(
        api.DELETE("/v1/automation-rules/{automationRuleId}", { params: { path: { automationRuleId: rule.id } } })
      ),
    keys.automationRules(ws)
  )
  const when = formatDate(rule.updated_at, i18n.locale)
  const removal = {
    title: t`Delete the rule ${rule.name}?`,
    description: <Trans>Its log goes with it. What it already changed stays in conversations.</Trans>,
    confirm: <Trans>Delete</Trans>,
    run: () => remove.mutateAsync().then(() => void replace(LIST, { block: false })),
  }
  return (
    <SettingsPage
      part="automation"
      page="Rules"
      back={{ label: t`Rules`, to: LIST }}
      title={rule.name}
      meta={
        <Badge variant="outline">
          <span
            aria-hidden
            className={rule.enabled ? "size-2 rounded-full bg-good" : "size-2 rounded-full bg-muted-foreground"}
          />
          {rule.enabled ? <Trans>On</Trans> : <Trans>Off</Trans>}
        </Badge>
      }
      icon={
        <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border bg-muted/40">
          <WorkflowIcon className="size-4 text-muted-foreground" />
        </span>
      }
      intro={
        <Trans>
          Number {place} in the rules list · changed {when}
        </Trans>
      }
      menu={[{ label: <Trans>Delete rule…</Trans>, danger: true, onSelect: () => ask(removal) }]}
    >
      <CardStack>
        <Summary rule={rule} />
        <NameCard rule={rule} />
        <WhenCard rule={rule} />
        <ConditionsCard rule={rule} />
        <ActionsCard rule={rule} />
        <EnabledCard rule={rule} />
        <RunsCard ruleId={rule.id} />
        <DangerCard
          title={<Trans>Delete the rule</Trans>}
          text={removal.description}
          action={
            <ConfirmButton {...removal}>
              <Trans>Delete…</Trans>
            </ConfirmButton>
          }
        />
      </CardStack>
      {dialog}
    </SettingsPage>
  )
}

function NewRule() {
  const { t } = useLingui()
  const { navigate, replace } = useRouter()
  const { workspaceId: ws } = useSession()
  const form = useDraft(null)
  const body = toBody(form.draft)
  const save = useChange(() => unwrap(api.POST("/v1/automation-rules", { body })), keys.automationRules(ws))
  const { issue, error, clear } = useRuleError(save)
  const d: typeof form = {
    ...form,
    set: (p) => {
      clear()
      form.set(p)
    },
    onInbox: (inboxId) => {
      clear()
      form.onInbox(inboxId)
    },
  }
  return (
    <SettingsPage part="automation" page="Rules" back={{ label: t`Rules`, to: LIST }} title={t`New rule`}>
      <CardStack>
        <SaveCard
          title={<Trans>New rule</Trans>}
          text={<Trans>It is added at the end of the list and starts on.</Trans>}
          changed
          ready={isComplete(d.draft, isPersonal(d.inbox))}
          saving={save.isPending}
          error={error}
          submit={<Trans>Create rule</Trans>}
          preview={
            canTry(d.draft.trigger, d.draft.inboxId) && (
              <TryPast inboxId={d.draft.inboxId} trigger={d.draft.trigger} conditions={body.conditions ?? []} />
            )
          }
          onCancel={() => void navigate(LIST)}
          onSave={() => save.mutate(undefined, { onSuccess: (r) => void replace(`${LIST}/${r.id}`, { block: false }) })}
        >
          <TextField
            id="rule-new-name"
            label={<Trans>Name</Trans>}
            autoFocus
            maxLength={100}
            className="max-w-sm"
            value={d.draft.name}
            placeholder={t`Close idle conversations`}
            onChange={(name) => d.set({ name })}
          />
          <WhenFields {...d} />
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">
              <Trans>If all of these match</Trans>
            </span>
            <ConditionFields {...d} issue={issue} />
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">
              <Trans>Then</Trans>
            </span>
            <ActionFields {...d} />
          </div>
        </SaveCard>
      </CardStack>
    </SettingsPage>
  )
}

export function RulePage() {
  const { t } = useLingui()
  const { ruleId } = useRoute("settings-automation-ruleId").params
  const { hash } = useRoute()
  const rules = useAutomationRules()
  const loaded = !!rules.data
  useEffect(() => {
    if (loaded && hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [loaded, hash])
  if (ruleId === "new") return <NewRule />
  const rows = (rules.data ?? []).toSorted((a, b) => a.position - b.position)
  const at = rows.findIndex((r) => r.id === ruleId)
  if (at < 0)
    return (
      <SettingsPage part="automation" page="Rules" back={{ label: t`Rules`, to: LIST }}>
        <Loaded query={rules}>
          {() => (
            <Note>
              <Trans>This rule was deleted.</Trans>
            </Note>
          )}
        </Loaded>
      </SettingsPage>
    )
  return <Editor key={ruleId} rule={rows[at]} place={at + 1} />
}
