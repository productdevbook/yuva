import { Trans, useLingui } from "@lingui/react/macro"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { ChevronDownIcon, ChevronUpIcon, ListPlusIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react"
import { useState } from "react"

import { ErrorLine, useConfirm } from "@/components/common"
import { EachBulkBar } from "@/components/common/EachBulk"
import { EmptyView } from "@/components/common/EmptyView"
import { ListRow } from "@/components/common/ListRow"
import { SelectAllRow } from "@/components/common/SelectAllRow"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { byPosition, useFieldTypeText } from "@/features/fields/value"
import { GeneralHeader, Intro } from "@/features/settings/GeneralTabs"
import { FieldForm } from "@/features/settings/fields/FieldForm"
import { SettingsList } from "@/components/common/SettingsGroup"
import { Section } from "@/components/common/FormParts"
import { Pill } from "@/components/common/ToneChip"
import { api, unwrap, type CustomField, type CustomFieldObject } from "@/lib/api"
import { useSelection } from "@/hooks/use-selection"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useCustomFields } from "@/lib/workspace"

const LIMIT = 50
const STEP = 10

type Editing = { field: CustomField | null; object: CustomFieldObject }

function ObjectSection({
  object,
  title,
  fields,
  onEdit,
  form,
}: {
  object: CustomFieldObject
  title: React.ReactNode
  fields: CustomField[]
  onEdit: (e: Editing) => void
  form?: React.ReactNode
}) {
  const { t } = useLingui()
  const qc = useQueryClient()
  const { workspaceId: ws } = useSession()
  const typeText = useFieldTypeText()
  const [confirm, confirmDialog] = useConfirm()
  const refresh = () => qc.invalidateQueries({ queryKey: keys.customFields(ws) })
  const remove = useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE("/v1/custom-fields/{customFieldId}", { params: { path: { customFieldId: id } } })),
    onSuccess: refresh,
  })
  const move = useMutation({
    mutationFn: async ({ from, to }: { from: number; to: number }) => {
      const order = [...fields]
      const [item] = order.splice(from, 1)
      order.splice(to, 0, item)
      await Promise.all(
        order.flatMap((f, i) =>
          f.position === i * STEP
            ? []
            : [
                unwrap(
                  api.PATCH("/v1/custom-fields/{customFieldId}", {
                    params: { path: { customFieldId: f.id } },
                    body: { position: i * STEP },
                  })
                ),
              ]
        )
      )
    },
    onSettled: refresh,
  })
  const selection = useSelection(fields.map((f) => f.id))
  const deleteNote =
    object === "conversation" ? (
      <Trans>Its values are cleared from every conversation, in the background. This cannot be undone.</Trans>
    ) : (
      <Trans>Contacts keep the values they hold; they show as plain attributes instead of a typed field.</Trans>
    )
  const count = (
    <span className="text-small text-faint tabular-nums" data-testid={`fields-count-${object}`}>
      {fields.length}/{LIMIT}
    </span>
  )
  return (
    <Section title={title} action={count}>
      {form}
      {fields.length === 0 ? (
        <EmptyView
          icon={<ListPlusIcon aria-hidden className="size-6 text-faint" />}
          title={<Trans>No fields yet</Trans>}
          text={
            object === "conversation" ? (
              <Trans>Agents fill these in beside the thread, such as an order number.</Trans>
            ) : (
              <Trans>Values every contact can carry, such as a plan or a company size.</Trans>
            )
          }
          className="p-6"
          testId={`fields-empty-${object}`}
        />
      ) : (
        <>
          <SelectAllRow selection={selection} total={fields.length} />
          <SettingsList label={t`Fields`}>
            {fields.map((f, i) => (
              <ListRow
                key={f.id}
                rowId={f.id}
                variant="two-line"
                testId="field-row"
                check={{
                  checked: selection.has(f.id),
                  selecting: selection.selecting,
                  name: f.name,
                  onToggle: (range) => selection.toggle(f.id, range),
                }}
                sender={<span data-key={f.key}>{f.name}</span>}
                labels={
                  f.required_on_close && (
                    <Pill tone="warning">
                      <Trans>Required to close</Trans>
                    </Pill>
                  )
                }
                title={
                  <span className="text-muted-foreground">
                    {typeText[f.type]}
                    {" · "}
                    <span className="font-mono">{f.key}</span>
                    {f.type === "select" && ` · ${f.options.length}`}
                  </span>
                }
                action={
                  <>
                    <Button
                      variant="plain"
                      size="icon-bar"
                      aria-label={t`Move up`}
                      disabled={i === 0 || move.isPending}
                      onClick={() => move.mutate({ from: i, to: i - 1 })}
                    >
                      <ChevronUpIcon />
                    </Button>
                    <Button
                      variant="plain"
                      size="icon-bar"
                      aria-label={t`Move down`}
                      disabled={i === fields.length - 1 || move.isPending}
                      onClick={() => move.mutate({ from: i, to: i + 1 })}
                    >
                      <ChevronDownIcon />
                    </Button>
                    <Button
                      variant="plain"
                      size="icon-bar"
                      aria-label={t`Edit`}
                      onClick={() => onEdit({ field: f, object })}
                    >
                      <PencilIcon />
                    </Button>
                    <Button
                      variant="plain"
                      size="icon-bar"
                      aria-label={t`Delete`}
                      data-testid="field-delete"
                      onClick={() => {
                        const name = f.name
                        confirm({
                          title: <Trans>Delete the field {name}?</Trans>,
                          description: deleteNote,
                          confirm: <Trans>Delete</Trans>,
                          run: () => remove.mutate(f.id),
                        })
                      }}
                    >
                      <Trash2Icon />
                    </Button>
                  </>
                }
              />
            ))}
          </SettingsList>
        </>
      )}
      <ErrorLine error={remove.error ?? move.error} />
      <EachBulkBar
        selection={selection}
        name={(id) => fields.find((f) => f.id === id)?.name ?? id}
        placement="sticky"
        actions={[
          {
            key: "delete",
            label: <Trans>Delete</Trans>,
            title: t`Delete the selected fields`,
            icon: <Trash2Icon aria-hidden />,
            bad: true,
            deletes: true,
            confirm: {
              title: <Trans>Delete the selected fields?</Trans>,
              description: deleteNote,
              confirm: <Trans>Delete</Trans>,
            },
            run: (id) =>
              unwrap(api.DELETE("/v1/custom-fields/{customFieldId}", { params: { path: { customFieldId: id } } })),
            after: () => void refresh(),
          },
        ]}
      />
      {confirmDialog}
    </Section>
  )
}

export function FieldsPage() {
  const fields = useCustomFields()
  const [editing, setEditing] = useState<Editing | null>(null)
  const sorted = [...(fields.data ?? [])].sort(byPosition)
  const of = (o: CustomFieldObject) => sorted.filter((f) => f.object === o)
  const nextPosition = (o: CustomFieldObject) =>
    Math.min(10000, of(o).reduce((m, f) => Math.max(m, f.position), -STEP) + STEP)
  const form = editing && (
    <FieldForm
      key={editing.field?.id ?? editing.object}
      field={editing.field}
      object={editing.object}
      nextPosition={nextPosition(editing.object)}
      onClose={() => setEditing(null)}
    />
  )
  const full = (o: CustomFieldObject) => of(o).length >= LIMIT
  const add = (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="bar" variant="ink" disabled={!!editing} />} data-testid="field-new">
        <PlusIcon />
        <Trans>New field</Trans>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuItem
          disabled={full("conversation")}
          onClick={() => setEditing({ field: null, object: "conversation" })}
          data-testid="field-new-conversation"
        >
          <Trans>Conversation field</Trans>
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={full("contact")}
          onClick={() => setEditing({ field: null, object: "contact" })}
          data-testid="field-new-contact"
        >
          <Trans>Contact field</Trans>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
  return (
    <>
      <GeneralHeader current="fields" plain />
      <Intro action={add}>
        <Trans>
          Typed values your team keeps on conversations and contacts, such as an order number or a plan. Agents edit
          them beside the thread.
        </Trans>
      </Intro>
      <ErrorLine error={fields.error} />
      <ObjectSection
        object="conversation"
        title={<Trans>Conversation fields</Trans>}
        fields={of("conversation")}
        onEdit={setEditing}
        form={editing?.object === "conversation" && form}
      />
      <ObjectSection
        object="contact"
        title={<Trans>Contact fields</Trans>}
        fields={of("contact")}
        onEdit={setEditing}
        form={editing?.object === "contact" && form}
      />
    </>
  )
}
