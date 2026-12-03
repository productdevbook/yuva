import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { ErrorLine } from "@/components/common"
import { RadioChoices } from "@/components/common/RadioChoices"
import { useSaveBarEntry } from "@/components/common/SaveBar"
import { SettingsGroup, SettingsRow } from "@/components/common/SettingsGroup"
import { Input } from "@/components/ui/input"
import { ChipGroup } from "@/components/common/ChipGroup"
import { api, unwrap } from "@/lib/api"
import { meKey, useSession } from "@/lib/session"
import { cn } from "@/lib/utils"

const PRESETS = [90, 365, 730, 2555]

function Days({ d }: { d: number }) {
  return <Plural value={d} one="# day" other="# days" />
}

export function RetentionForm() {
  const { t } = useLingui()
  const qc = useQueryClient()
  const { membership } = useSession()
  const current = membership.workspace.retention_days?.toString() ?? ""
  const [mode, setMode] = useState<"keep" | "del">(current === "" ? "keep" : "del")
  const [days, setDays] = useState(current)
  const isOwner = membership.role === "owner"
  const value = mode === "keep" ? "" : days
  const save = useMutation({
    mutationFn: () =>
      unwrap(api.PATCH("/v1/workspace", { body: { retention_days: value === "" ? null : Number(value) } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: meKey }),
  })
  const dirty = value !== current
  const n = Number(days)
  const invalid = mode === "del" && (days === "" || !Number.isInteger(n) || n < 1 || n > 36500)
  const submit = useSaveBarEntry({ enabled: dirty, pending: save.isPending })
  const pick = (next: "keep" | "del") => {
    if (!isOwner) return
    setMode(next)
    if (next === "del" && days === "") setDays("365")
  }
  return (
    <SettingsGroup
      id="w-ws"
      flush
      title={<Trans>Workspace</Trans>}
      description={<Trans>Shown to your team and in e-mails from Yuva</Trans>}
      onSubmit={() => !invalid && save.mutate()}
      className="scroll-mt-4"
      testId="workspace-general"
    >
      <SettingsRow title={<Trans>Name</Trans>} description={<Trans>Set when the workspace was made</Trans>}>
        <span className="min-w-0 text-small [overflow-wrap:anywhere] text-muted-foreground">
          {membership.workspace.name}
        </span>
      </SettingsRow>
      <div className="flex min-w-0 flex-col pt-3">
        <span className="pb-2 text-small font-medium">
          <Trans>Closed conversations</Trans>
        </span>
        <RadioChoices
          id="retention"
          look="ruled"
          label={t`Closed conversations`}
          value={mode}
          onChange={pick}
          className="border-b-0"
          items={[
            {
              value: "keep",
              title: <Trans>Keep everything</Trans>,
              hint: <Trans>Conversations, attachments and raw e-mails stay until someone deletes them.</Trans>,
              disabled: !isOwner,
              testId: "retention-keep",
            },
            {
              value: "del",
              title: <Trans>Delete after a set time</Trans>,
              hint: <Trans>A daily run deletes what nobody touched for that long.</Trans>,
              disabled: !isOwner,
              testId: "retention-delete",
            },
          ]}
        />
      </div>
      {mode === "del" && (
        <SettingsRow title={<Trans>Delete after (days)</Trans>} htmlFor="retention-days" fill>
          <Input
            id="retention-days"
            type="number"
            inputMode="numeric"
            min={1}
            max={36500}
            value={days}
            disabled={!isOwner}
            aria-invalid={invalid || undefined}
            aria-describedby="retention-days-msg"
            onChange={(e) => setDays(e.target.value)}
            className="w-32"
          />
          <p
            id="retention-days-msg"
            className={cn("m-0 text-caption", invalid ? "text-bad" : "text-muted-foreground")}
            role={invalid ? "alert" : undefined}
          >
            {invalid ? <Trans>Enter whole days from 1 to 36,500.</Trans> : <Days d={Number.isFinite(n) ? n : 0} />}
          </p>
          <ChipGroup
            value={days}
            onChange={setDays}
            options={PRESETS.map((d) => [String(d), <Days key={d} d={d} />] as const)}
            label={t`Days`}
            disabled={!isOwner}
          />
        </SettingsRow>
      )}
      {!isOwner && (
        <p className="m-0 py-3 text-caption text-muted-foreground">
          <Trans>Only owners can change this.</Trans>
        </p>
      )}
      {save.error ? <ErrorLine error={save.error} className="py-3" /> : null}
      <button type="submit" hidden ref={submit} tabIndex={-1} aria-hidden />
    </SettingsGroup>
  )
}
