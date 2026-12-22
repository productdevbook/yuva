import { Plural, Trans, useLingui } from "@lingui/react/macro"
import { DownloadIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import { PanelDialog } from "@/components/PanelDialog"
import { CheckLine, ConfirmButton, Segments } from "@/components/SettingsBlocks"
import { Card, CardRow } from "@/components/SettingsCard"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { PersonPicker } from "@/features/contact/MergeDialog"
import { usePersonName } from "@/features/contact/name"
import { useContact } from "@/features/contact/queries"
import { FieldRow, PickField, TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { SettingsPage } from "@/features/settings/SettingsPage"
import {
  exportDatesValid,
  exportDownloadUrl,
  exportInput,
  exportUnfinished,
  useConversationExportActions,
  useConversationExports,
  type ExportForm,
} from "@/features/settings/workspace/exports"
import { ApiError, type Contact, type ConversationExport } from "@/lib/api"
import { formatBytes, formatDate, formatDateTime } from "@/lib/format"
import { useSession } from "@/lib/session"
import { useInboxes, useMemberMap } from "@/lib/workspace"

const ALL = "all"

function NewExport({ running }: { running: boolean }) {
  const { t } = useLingui()
  const nameOf = usePersonName()
  const inboxes = (useInboxes().data ?? []).filter((i) => !i.owner_member_id)
  const { create } = useConversationExportActions()
  const [form, setForm] = useState<Omit<ExportForm, "contactId">>({
    format: "json",
    inboxId: "",
    from: "",
    to: "",
    notes: false,
  })
  const [person, setPerson] = useState<Contact>()
  const [picking, setPicking] = useState(false)
  const set = (patch: Partial<ExportForm>) => setForm((f) => ({ ...f, ...patch }))
  const valid = exportDatesValid(form)
  const limited = create.error instanceof ApiError && create.error.status === 429
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (valid && !create.isPending) create.mutate(exportInput({ ...form, contactId: person?.id }))
      }}
    >
      <Card
        title={<Trans>Export conversations with their messages</Trans>}
        text={
          <Trans>
            A ZIP file. Spam, the Trash, personal mailboxes and drafts are left out; attachments are only named.
          </Trans>
        }
        foot={
          <>
            <p>
              <Trans>One export runs at a time, and at most 5 start in 24 hours.</Trans>
            </p>
            <Button type="submit" size="sm" className="max-sm:h-10" disabled={!valid || running || create.isPending}>
              {create.isPending && <Spinner data-icon="inline-start" />}
              <Trans>Export</Trans>
            </Button>
          </>
        }
      >
        <FieldGroup className="gap-4">
          <Segments
            label={t`Format`}
            value={form.format}
            options={[
              ["json", "JSON"],
              ["csv", "CSV"],
            ]}
            onChange={(format) => set({ format })}
          />
          <PickField
            id="export-inbox"
            label={<Trans>Inbox</Trans>}
            value={form.inboxId || ALL}
            options={[[ALL, t`All inboxes`], ...inboxes.map((i): [string, string] => [i.id, i.name])]}
            onChange={(id) => set({ inboxId: id === ALL ? "" : id })}
          />
          <FieldRow id="export-person" label={<Trans>Person</Trans>}>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Button
                id="export-person"
                type="button"
                variant="outline"
                size="sm"
                className="max-w-full min-w-0 max-sm:h-10"
                onClick={() => setPicking(true)}
              >
                <span className="truncate" dir="auto">
                  {person ? nameOf(person) : <Trans>Everyone</Trans>}
                </span>
              </Button>
              {person && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="max-sm:h-10"
                  onClick={() => setPerson(undefined)}
                >
                  <Trans>Remove</Trans>
                </Button>
              )}
            </div>
          </FieldRow>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              id="export-from"
              label={<Trans context="date range">From</Trans>}
              type="date"
              max={form.to || undefined}
              value={form.from}
              onChange={(from) => set({ from })}
            />
            <TextField
              id="export-to"
              label={<Trans context="date range">To</Trans>}
              type="date"
              min={form.from || undefined}
              error={!valid && <Trans>The end must be after the start.</Trans>}
              value={form.to}
              onChange={(to) => set({ to })}
            />
          </div>
          <CheckLine
            id="export-notes"
            title={<Trans>Include internal notes</Trans>}
            checked={form.notes}
            onChange={(notes) => set({ notes })}
          />
          <ErrorAlert error={limited ? t`One export runs at a time, and at most 5 start in 24 hours.` : create.error} />
        </FieldGroup>
      </Card>
      {picking && (
        <PanelDialog title={<Trans>Search people</Trans>} onClose={() => setPicking(false)}>
          <PersonPicker
            onPick={(c) => {
              setPerson(c)
              setPicking(false)
            }}
          />
        </PanelDialog>
      )}
    </form>
  )
}

function useFilterText() {
  const { t, i18n } = useLingui()
  const inboxes = useInboxes().data ?? []
  const day = (at: string, back = 0) => formatDate(new Date(Date.parse(at) - back).toISOString(), i18n.locale)
  return ({ filters: f, include_notes }: ConversationExport, person: string) =>
    [
      f.inbox_id ? (inboxes.find((i) => i.id === f.inbox_id)?.name ?? t`Deleted inbox`) : t`All inboxes`,
      person,
      (f.since || f.until) && `${f.since ? day(f.since) : "…"} – ${f.until ? day(f.until, 1) : "…"}`,
      include_notes && t`with internal notes`,
    ]
      .filter(Boolean)
      .join(" · ")
}

function ExportRow({ e }: { e: ConversationExport }) {
  const { i18n } = useLingui()
  const { workspaceId: ws } = useSession()
  const { remove } = useConversationExportActions()
  const nameOf = usePersonName()
  const filterText = useFilterText()
  const contact = useContact(e.filters.contact_id).data
  const members = useMemberMap()
  const maker = e.created_by && members.get(e.created_by)
  const author = maker && (maker.name || maker.email)
  const created = formatDateTime(e.created_at, i18n.locale)
  const expires = formatDateTime(e.expires_at, i18n.locale)
  const conversations = e.conversations ?? 0
  const count = e.messages ?? 0
  return (
    <div role="listitem" className="border-t first:border-t-0">
      <CardRow className="flex-wrap">
        <div className="flex min-w-0 flex-1 basis-56 flex-col gap-0.5 text-[13px] text-muted-foreground">
          <span className="flex items-center gap-2 text-sm text-foreground">
            {exportUnfinished(e) && <Spinner aria-hidden />}
            {[created, e.format.toUpperCase(), author].filter(Boolean).join(" · ")}
          </span>
          <span className="break-words" dir="auto">
            {filterText(e, contact ? nameOf(contact) : "")}
          </span>
          {e.state === "failed" ? (
            <span className="text-destructive">
              {e.error === "too_large" ? (
                <Trans>The file would be larger than 2 GiB. Choose one inbox or fewer days.</Trans>
              ) : (
                <Trans>The export failed on the server.</Trans>
              )}
            </span>
          ) : e.state === "done" ? (
            <span>
              <Plural value={conversations} one="# conversation" other="# conversations" />
              {" · "}
              <Plural value={count} one="# message" other="# messages" />
              {` · ${formatBytes(e.size_bytes ?? 0, i18n.locale)} · `}
              <Trans>Expires {expires}</Trans>
            </span>
          ) : (
            <span>
              <Trans>Preparing</Trans>
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {e.state === "done" && (
            <Button
              variant="outline"
              size="sm"
              className="max-sm:h-10"
              nativeButton={false}
              render={<a href={exportDownloadUrl(e.id, ws)} download />}
            >
              <DownloadIcon data-icon="inline-start" />
              <Trans>Download</Trans>
            </Button>
          )}
          <ConfirmButton
            variant="ghost"
            title={<Trans>Delete</Trans>}
            description={<Trans>The files are gone for everyone.</Trans>}
            confirm={<Trans>Delete</Trans>}
            run={() => remove.mutateAsync(e.id)}
          >
            <Trans>Delete</Trans>
          </ConfirmButton>
        </div>
      </CardRow>
    </div>
  )
}

export function ExportsPage() {
  const { t } = useLingui()
  const list = useConversationExports()
  return (
    <SettingsPage part="exports">
      <NewExport running={!!list.data?.some(exportUnfinished)} />
      <Loaded query={list} empty={<Trans>No exports yet.</Trans>}>
        {(items) => (
          <Card
            rows={
              <div role="list" aria-label={t`Exports`} aria-live="polite">
                {items.map((e) => (
                  <ExportRow key={e.id} e={e} />
                ))}
              </div>
            }
            foot={
              <p>
                <Trans>
                  Files are deleted after 7 days, and sooner when a person, a conversation or a message is deleted for
                  good.
                </Trans>
              </p>
            }
          />
        )}
      </Loaded>
    </SettingsPage>
  )
}
