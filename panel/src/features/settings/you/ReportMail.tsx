import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { SaveCard } from "@/components/SettingsCard"
import { RadioList } from "@/components/SettingsBlocks"
import { Button } from "@/components/ui/button"
import { InboxScopeField } from "@/features/settings/inbox/InboxScope"
import { api, unwrap } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import type { components } from "@/lib/schema.gen"
import { useSession } from "@/lib/session"

type Subscription = components["schemas"]["ReportSubscription"]
type Cadence = components["schemas"]["ReportSubscriptionCadence"]

function useSubscription() {
  const { workspaceId: ws } = useSession()
  return useQuery({
    queryKey: ["ws", ws, "report-subscription"],
    queryFn: () => unwrap(api.GET("/v1/me/report-subscription")),
  })
}

function Form({ saved }: { saved: Subscription }) {
  const { t, i18n } = useLingui()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const [cadence, setCadence] = useState<Cadence>(saved.cadence)
  const [inboxIds, setInboxIds] = useState(saved.inbox_ids)
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.PUT("/v1/me/report-subscription", {
          body: { cadence, inbox_ids: cadence === "none" ? [] : inboxIds },
        })
      ),
    onSuccess: (s) => qc.setQueryData(["ws", ws, "report-subscription"], s),
  })
  const send = useMutation({ mutationFn: () => unwrap(api.POST("/v1/me/report-subscription/send")) })
  const changed = cadence !== saved.cadence || inboxIds.join() !== saved.inbox_ids.join()
  const last = saved.last_sent_at && formatDateTime(saved.last_sent_at, i18n.locale)
  return (
    <SaveCard
      title={<Trans>Summary by e-mail</Trans>}
      text={
        <Trans>
          The support figures of your inboxes in one e-mail: conversations, replies, reply and resolution times,
          targets. No customer messages.
        </Trans>
      }
      note={
        last ? (
          <Trans>Last sent {last}.</Trans>
        ) : (
          <Trans>Weekly comes on Monday, monthly on the 1st, at 08:00 in your time zone.</Trans>
        )
      }
      changed={changed}
      saving={save.isPending}
      error={save.error}
      onCancel={() => {
        setCadence(saved.cadence)
        setInboxIds(saved.inbox_ids)
      }}
      onSave={() => save.mutate()}
    >
      <RadioList<Cadence>
        id="report-cadence"
        label={t`How often`}
        row
        value={cadence}
        onChange={setCadence}
        options={[
          { value: "none", title: <Trans>Never</Trans> },
          { value: "weekly", title: <Trans>Weekly</Trans> },
          { value: "monthly", title: <Trans>Monthly</Trans> },
        ]}
      />
      {cadence !== "none" && (
        <InboxScopeField
          id="report-inboxes"
          value={inboxIds}
          onChange={setInboxIds}
          hint={<Trans>Left empty, every inbox you can see.</Trans>}
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="max-sm:h-10"
          disabled={send.isPending}
          onClick={() => send.mutate()}
        >
          <Trans>Send me one now</Trans>
        </Button>
        {send.isSuccess && (
          <span role="status" className="text-[13px] text-muted-foreground">
            <Trans>On its way to your e-mail address.</Trans>
          </span>
        )}
      </div>
      <ErrorAlert error={send.error} />
    </SaveCard>
  )
}

export function ReportMailCard() {
  const sub = useSubscription().data
  if (!sub) return null
  return <Form key={sub.updated_at ?? "new"} saved={sub} />
}
