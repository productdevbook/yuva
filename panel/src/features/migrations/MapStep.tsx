import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { useMutation } from "@tanstack/react-query"
import { useState } from "react"
import { useRouter } from "@hamur/adapter-react"

import { Choices } from "@/components/Choices"
import { ErrorAlert } from "@/components/ErrorAlert"
import { SettingsPart } from "@/components/SettingsPart"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Frame } from "@/features/migrations/Frame"
import { KEEP_NAME, labelValue, mapBody, mapDraft, SAME_INBOX, sameAddress } from "@/features/migrations/mapValues"
import { MapTarget, useTargetChannel } from "@/features/migrations/MapTarget"
import { Mapping, type Row } from "@/features/migrations/Mapping"
import { FolderWord } from "@/features/migrations/parts"
import { Note } from "@/features/settings/Note"
import { useMigrationFolders, useMigrationStep, useUpdateMigration } from "@/features/migrations/queries"
import { TeamAddresses } from "@/features/migrations/TeamAddresses"
import { isHelpdesk } from "@/features/migrations/text"
import { SwitchField, TextField } from "@/features/settings/inputs"
import type { Migration, MigrationPreset } from "@/lib/api"
import { memberName, useInboxes, useLabels, useMembers } from "@/lib/workspace"

export default function MapStep({ m, preset }: { m: Migration; preset: MigrationPreset }) {
  const { t } = useLingui()
  const { navigate } = useRouter()
  const inboxes = useInboxes().data ?? []
  const members = useMembers().data ?? []
  const labels = useLabels().data ?? []
  const folders = useMigrationFolders(m.id).data ?? []
  const update = useUpdateMigration(m.id)
  const scan = useMigrationStep(m.id, "scan")
  const locked = !m.actions.includes("update")
  const address = m.source_address
  const desk = isHelpdesk(m.source)
  const provider = preset.name
  const [inboxId, setInboxId] = useState(m.inbox_id ?? "")
  const [d, setD] = useState(() => mapDraft(m))
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }))
  const { channel } = useTargetChannel(inboxId, address)
  const inboxName = inboxes.find((i) => i.id === inboxId)?.name ?? ""
  const days = Number(d.days) || 14
  const suggestions = m.team_suggestions ?? []

  const memberFor = (a: string) =>
    d.people[a.toLowerCase()] ?? members.find((x) => sameAddress(x.email, a))?.id ?? KEEP_NAME
  const memberOptions: Row["options"] = [
    ...members.map((x): [string, string] => [x.id, memberName(x)]),
    [KEEP_NAME, t`Keep the name only`],
  ]
  const personRow = (sender: string, more: Partial<Row>): Row => ({
    id: sender,
    name: sender,
    label: t`Team member for ${sender}`,
    value: memberFor(sender),
    options: memberOptions,
    onChange: (v) => set({ people: { ...d.people, [sender.toLowerCase()]: v } }),
    ...more,
  })
  const senders = desk ? suggestions.map((a) => a.address) : [address, ...d.team]

  const labelNames = desk
    ? [
        ...new Set([
          ...m.options.labels.map((l) => l.folder),
          ...(m.estimate?.labels ?? []).filter((l) => l.action === "create").map((l) => l.name),
        ]),
      ].sort((a, b) => a.localeCompare(b))
    : folders.filter((f) => (f.kind === "user" || f.kind === "label") && f.use !== "skip").map((f) => f.name)
  const labelFor = (folder: string) => {
    const f = desk ? undefined : folders.find((x) => x.name === folder)
    return d.labels[folder] ?? (f ? labelValue({ action: f.label_action, label_id: f.label_id }) : "create")
  }

  const deskFolders = desk ? folders.filter((f) => f.selected) : []
  const inboxFor = (folder: string) => {
    const f = folders.find((x) => x.name === folder)
    const id = d.inboxes[folder] ?? (f?.inbox_id !== m.inbox_id ? f?.inbox_id : undefined)
    return id && id !== inboxId && inboxes.some((i) => i.id === id) ? id : SAME_INBOX
  }

  const save = useMutation({
    mutationFn: async () => {
      const next = await update.mutateAsync(
        mapBody({
          m,
          d,
          desk,
          inboxId,
          channelId: channel!.id,
          people: senders.map((a) => [a, memberFor(a)]),
          labels: labelNames.map((f) => [f, labelFor(f)]),
          inboxes: deskFolders.map((f) => [f.name, inboxFor(f.name)]),
        })
      )
      if (next.state === "connected" && next.actions.includes("scan")) await scan.mutateAsync()
    },
    onSuccess: () => void navigate(`/migrations/${m.id}/review`),
  })

  return (
    <Frame
      step="map"
      m={m}
      title={<Trans>Where does it go?</Trans>}
      text={
        desk ? (
          <Trans>
            Pick the inboxes for {provider}'s conversations, which member each agent is, and how tags become labels.
            Changing these after the scan plans the import again in a moment.
          </Trans>
        ) : (
          <Trans>
            Pick the inbox for {address}, who on your team wrote what, and how folders become labels. Changing these
            after the scan plans the import again in a moment.
          </Trans>
        )
      }
    >
      {locked && (
        <Note>
          <Trans>The scan is running. You can change these when it is done.</Trans>
        </Note>
      )}
      <MapTarget address={address} inboxId={inboxId} disabled={locked} onInbox={setInboxId} />
      {deskFolders.length > 0 && (
        <SettingsPart
          title={<FolderWord m={m} />}
          text={
            <Trans>
              Each goes into its inbox's e-mail channel for its address, else that inbox's oldest e-mail channel, so
              replies reach the customer. An inbox without an e-mail channel keeps them as history only.
            </Trans>
          }
        >
          <Mapping
            disabled={locked}
            rows={deskFolders.map((f) => {
              const name = f.name
              return {
                id: String(f.id),
                name,
                text: f.address,
                label: t`Inbox for ${name}`,
                value: inboxFor(name),
                options: [
                  [SAME_INBOX, inboxName ? t`Same as above: ${inboxName}` : t`Same as above`],
                  ...inboxes.filter((i) => i.id !== inboxId).map((i): [string, string] => [i.id, i.name]),
                ],
                onChange: (v) => set({ inboxes: { ...d.inboxes, [name]: v } }),
              }
            })}
          />
        </SettingsPart>
      )}
      {desk ? (
        <SettingsPart
          title={<Trans>Agents</Trans>}
          text={
            <Trans>
              An agent's replies, notes and assigned conversations become the member's. Without a member, the agent's
              name is kept.
            </Trans>
          }
        >
          {suggestions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              <Trans>The scan found no agents.</Trans>
            </p>
          ) : (
            <Mapping
              disabled={locked}
              rows={suggestions.map((a) =>
                personRow(a.address, {
                  name: a.name || a.address,
                  text: <Plural value={a.messages} one="# assigned conversation" other="# assigned conversations" />,
                })
              )}
            />
          )}
        </SettingsPart>
      ) : (
        <SettingsPart
          title={<Trans>Your team</Trans>}
          text={
            <Trans>
              Mail from these addresses is imported as sent by your team. Your members' sign-in addresses count too.
            </Trans>
          }
        >
          <Mapping
            disabled={locked}
            rows={senders.map((a) =>
              personRow(a, {
                onRemove: a === address ? undefined : () => set({ team: d.team.filter((x) => !sameAddress(x, a)) }),
              })
            )}
          />
          <TeamAddresses
            address={address}
            suggestions={suggestions}
            team={d.team}
            disabled={locked}
            onTeam={(team) => set({ team })}
          />
        </SettingsPart>
      )}
      {labelNames.length > 0 && (
        <SettingsPart
          title={desk ? <Trans>Tags</Trans> : <Trans>Labels</Trans>}
          text={
            desk ? (
              <Trans>{provider}'s tags become Yuva labels on their conversations.</Trans>
            ) : (
              <Trans>Your folders and labels become Yuva labels on the conversations they hold.</Trans>
            )
          }
        >
          <Mapping
            disabled={locked}
            rows={labelNames.map((name) => {
              const folder = name
              return {
                id: name,
                name,
                label: t`Label for ${name}`,
                value: labelFor(name),
                options: [
                  ["create", t`New label “${folder}”`],
                  ["none", t`No label`],
                  ...labels.map((l): [string, string] => [`existing:${l.id}`, l.name]),
                ],
                onChange: (v) => set({ labels: { ...d.labels, [name]: v } }),
              }
            })}
          />
        </SettingsPart>
      )}
      <SettingsPart
        title={<Trans>Status</Trans>}
        text={
          desk ? (
            <Trans>Each conversation keeps the status {provider} reports for it: open, pending or closed.</Trans>
          ) : d.closeAll ? (
            <Trans>Every imported conversation is closed.</Trans>
          ) : (
            <Trans>Newer ones stay open when the customer wrote last, pending when your team did.</Trans>
          )
        }
      >
        {!desk && (
          <fieldset disabled={locked} className="flex flex-col gap-4">
            <Choices
              label={t`Status`}
              value={d.closeAll ? "all" : "older"}
              options={[
                ["older", t`Close older conversations`],
                ["all", t`Close everything`],
              ]}
              onChange={(v) => set({ closeAll: v === "all" })}
            />
            {!d.closeAll && (
              <TextField
                id="migration-close-days"
                label={<Trans>Close conversations older than {days} days</Trans>}
                inputMode="numeric"
                className="w-24"
                value={d.days}
                onChange={(v) => set({ days: v.replace(/\D/g, "") })}
              />
            )}
          </fieldset>
        )}
        {!["zendesk", "front", "freshdesk"].includes(m.source) && (
          <SwitchField
            id="migration-keep"
            label={<Trans>Keep original messages</Trans>}
            hint={
              <Trans>Each message's original source is stored, as for mail that arrives live. Uses more storage.</Trans>
            }
            checked={d.keep}
            disabled={locked}
            onChange={(keep) => set({ keep })}
          />
        )}
      </SettingsPart>
      <ErrorAlert error={save.error} />
      <Button
        className="self-start"
        disabled={!inboxId || !channel || locked || save.isPending}
        onClick={() => save.mutate()}
      >
        {save.isPending && <Spinner data-icon="inline-start" />}
        <Trans>Continue</Trans>
      </Button>
    </Frame>
  )
}
