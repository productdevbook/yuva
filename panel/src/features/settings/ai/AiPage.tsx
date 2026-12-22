import { Trans, useLingui } from "@lingui/react/macro"

import { ProductMark } from "@/components/ProductMark"
import { Dot } from "@/components/SettingsBlocks"
import { Card, CardRow, CardStack, SearchRows } from "@/components/SettingsCard"
import { Connected } from "@/features/settings/ai/Connected"
import { KeyForm } from "@/features/settings/ai/KeyForm"
import { useAgents } from "@/features/settings/ai/queries"
import { useAi } from "@/features/settings/ai/useAi"
import { Loaded } from "@/features/settings/Loaded"
import { Note } from "@/features/settings/Note"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useSession } from "@/lib/session"

function Agents() {
  const { t } = useLingui()
  const agents = useAgents()
  if (agents.length === 0) return null
  return (
    <Card
      title={<Trans>Inboxes</Trans>}
      text={<Trans>Each inbox has an agent of its own, which answers only from that inbox’s knowledge.</Trans>}
      rows={
        <SearchRows items={agents} text={(a) => a.inbox.name} label={t`Search`}>
          {(shown) => (
            <div className="border-t">
              {shown.map(({ inbox, ai }) => (
                <CardRow
                  key={inbox.id}
                  to={`/settings/ai/${inbox.id}`}
                  icon={<ProductMark inbox={inbox} size="sm" />}
                  title={inbox.name}
                  end={
                    ai &&
                    (ai.set_up ? (
                      <Dot tone="good">
                        <Trans>Ready</Trans>
                      </Dot>
                    ) : (
                      <Dot tone="muted">
                        <Trans>Not set up</Trans>
                      </Dot>
                    ))
                  }
                />
              ))}
            </div>
          )}
        </SearchRows>
      }
    />
  )
}

export function AiPage() {
  const { canManage } = useSession()
  const ai = useAi(true)
  return (
    <SettingsPage
      part="ai"
      intro={
        <Trans>Answers questions from your help center and your own texts, with your own Claude or OpenAI key.</Trans>
      }
    >
      <CardStack>
        <Loaded query={ai}>
          {(data) =>
            data.connection ? (
              <Connected ai={data} connection={data.connection} />
            ) : canManage ? (
              <KeyForm />
            ) : (
              <Note>
                <Trans>No key is connected. An owner or admin connects Claude or OpenAI here.</Trans>
              </Note>
            )
          }
        </Loaded>
        {ai.data && <Agents />}
      </CardStack>
    </SettingsPage>
  )
}
