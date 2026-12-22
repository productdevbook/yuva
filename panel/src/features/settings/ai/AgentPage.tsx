import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { useState } from "react"
import { useRoute } from "@hamur/adapter-react"

import { LineTabs } from "@/components/LineTabs"
import { LinkButton } from "@/components/LinkButton"
import { ProductMark } from "@/components/ProductMark"
import { Card, CardStack } from "@/components/SettingsCard"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { AgentCards, AgentFacts } from "@/features/settings/ai/AgentCards"
import { FileButton } from "@/features/settings/ai/FileButton"
import { Knowledge } from "@/features/settings/ai/Knowledge"
import { useInboxAi, useSaveInboxAi } from "@/features/settings/ai/queries"
import { QuestionDialog } from "@/features/settings/ai/QuestionDialog"
import { Questions } from "@/features/settings/ai/Questions"
import { textLink, useAiError } from "@/features/settings/ai/text"
import { TryIt } from "@/features/settings/ai/TryIt"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useAddress } from "@/hooks/use-address"
import type { AiInbox, Inbox } from "@/lib/api"
import { useSession } from "@/lib/session"
import { useInboxes } from "@/lib/workspace"

type Tab = "settings" | "knowledge" | "try" | "questions"

function SetUp({ inboxId }: { inboxId: string }) {
  const { canManage } = useSession()
  const save = useSaveInboxAi(inboxId)
  const errorText = useAiError()
  return (
    <Card
      title={<Trans>This inbox has no agent yet</Trans>}
      text={
        <Trans>
          Once set up, it reads the published articles of this inbox’s help center and the texts you add. Customers see
          nothing of it.
        </Trans>
      }
      foot={
        canManage ? (
          <>
            <p role={save.error ? "alert" : undefined} className={save.error ? "text-destructive" : undefined}>
              {errorText(save.error)}
            </p>
            <Button size="sm" disabled={save.isPending} onClick={() => save.mutate({})}>
              {save.isPending && <Spinner data-icon="inline-start" />}
              <Trans>Set up the agent</Trans>
            </Button>
          </>
        ) : (
          <p>
            <Trans>Owners and admins change this setting.</Trans>
          </p>
        )
      }
    />
  )
}

function Body({ tab, inbox, agent, onAdd }: { tab: Tab; inbox: Inbox; agent: AiInbox; onAdd: () => void }) {
  const { canManage } = useSession()
  if (tab === "knowledge") return <Knowledge agent={agent} />
  if (tab === "try") return <TryIt inbox={inbox} agent={agent} />
  if (tab === "questions") return <Questions inboxId={inbox.id} onAdd={onAdd} />
  return canManage ? <AgentCards inbox={inbox} agent={agent} /> : <AgentFacts agent={agent} />
}

export function AgentPage() {
  const { t } = useLingui()
  const { canManage } = useSession()
  const { inboxId } = useRoute("settings-ai-inboxId").params
  const { params, open } = useAddress()
  const inboxes = useInboxes()
  const inbox = inboxes.data?.find((i) => i.id === inboxId)
  const agent = useInboxAi(inboxId)
  const [adding, setAdding] = useState(false)
  const wanted = params.get("tab")
  const tab: Tab =
    wanted === "knowledge" || wanted === "questions" || (wanted === "try" && canManage) ? wanted : "settings"
  const tabs: [Tab, React.ReactNode][] = [
    ["settings", t`Settings`],
    ["knowledge", t`Knowledge`],
  ]
  if (canManage) tabs.push(["try", t`Try it`])
  tabs.push(["questions", t`Saved questions`])
  const ready = agent.data?.set_up
  return (
    <SettingsPage
      part="ai"
      back={{ label: t`AI agent`, to: "/settings/ai" }}
      title={inbox?.name ?? t`AI agent`}
      icon={<ProductMark inbox={inbox} />}
      actions={
        ready &&
        canManage &&
        (tab === "knowledge" ? (
          <>
            <FileButton inboxId={inboxId}>
              <Trans>Add file</Trans>
            </FileButton>
            <LinkButton size="sm" to={textLink(inboxId, "new")}>
              <PlusIcon data-icon="inline-start" />
              <Trans>Add text</Trans>
            </LinkButton>
          </>
        ) : (
          tab === "questions" && (
            <Button size="sm" onClick={() => setAdding(true)}>
              <PlusIcon data-icon="inline-start" />
              <Trans>Add question</Trans>
            </Button>
          )
        ))
      }
      nav={
        ready && (
          <LineTabs
            label={t`AI agent`}
            value={tab}
            tabs={tabs}
            onChange={(v) => open({ tab: v === "settings" ? "" : v })}
          />
        )
      }
    >
      <CardStack>
        <Loaded query={agent}>
          {(data) => (
            <Loaded query={inboxes}>
              {() =>
                inbox &&
                (data.set_up ? (
                  <Body tab={tab} inbox={inbox} agent={data} onAdd={() => setAdding(true)} />
                ) : (
                  <SetUp inboxId={inboxId} />
                ))
              }
            </Loaded>
          )}
        </Loaded>
      </CardStack>
      {adding && <QuestionDialog inboxId={inboxId} onClose={() => setAdding(false)} />}
    </SettingsPage>
  )
}
