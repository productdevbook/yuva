import { Trans, useLingui } from "@lingui/react/macro"
import { useState } from "react"

import type { Removal } from "@/components/RemoveButton"
import { EmptyPage } from "@/components/EmptyPage"
import { ErrorAlert } from "@/components/ErrorAlert"
import { SelectList } from "@/components/SelectList"
import { SettingsPart } from "@/components/SettingsPart"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { byPosition, useFieldTypeText } from "@/features/fields/value"
import { FieldDialog } from "@/features/settings/inbox/FieldDialog"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { RowMenu, useMoveActions } from "@/features/settings/RowMenu"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap, type CustomField, type CustomFieldObject } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useCustomFields } from "@/lib/workspace"

const LIMIT = 50
const STEP = 10

function Fields({ object, fields }: { object: CustomFieldObject; fields: CustomField[] }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const types = useFieldTypeText()
  const moves = useMoveActions()
  const [editing, setEditing] = useState<CustomField | "new" | null>(null)
  const remove = useChange(
    (customFieldId: string) =>
      unwrap(api.DELETE("/v1/custom-fields/{customFieldId}", { params: { path: { customFieldId } } })),
    keys.customFields(ws)
  )
  const move = useChange(
    (ids: string[]) =>
      Promise.all(
        ids.map((customFieldId, i) =>
          unwrap(
            api.PATCH("/v1/custom-fields/{customFieldId}", {
              params: { path: { customFieldId } },
              body: { position: i * STEP },
            })
          )
        )
      ),
    keys.customFields(ws)
  )
  const conversation = object === "conversation"
  const text = conversation ? (
    <Trans>Agents fill these in beside the thread, such as an order number.</Trans>
  ) : (
    <Trans>Values every contact can carry, such as a plan or a company size.</Trans>
  )
  const removal: Removal = {
    description: conversation ? (
      <Trans>Their values are cleared from every conversation, in the background. This cannot be undone.</Trans>
    ) : (
      <Trans>Contacts keep the values they hold; they show as plain attributes instead of a typed field.</Trans>
    ),
    run: remove.mutateAsync,
  }
  const add = fields.length < LIMIT && (
    <Button variant="outline" className="self-start" onClick={() => setEditing("new")}>
      <Trans>New field</Trans>
    </Button>
  )
  return (
    <SettingsPart
      title={conversation ? <Trans>Conversation fields</Trans> : <Trans>Contact fields</Trans>}
      text={fields.length > 0 && text}
    >
      {fields.length === 0 ? (
        <EmptyPage title={text} action={add} />
      ) : (
        <>
          <SelectList
            label={conversation ? t`Conversation fields` : t`Contact fields`}
            keys={conversation}
            onOpen={(id) => setEditing(fields.find((f) => f.id === id) ?? null)}
            rows={fields.map((f) => ({
              id: f.id,
              name: f.name,
              text: `${types[f.type]} · ${f.key}${f.type === "select" ? ` · ${f.options.length}` : ""}`,
              end: (
                <>
                  {f.required_on_close && (
                    <Badge variant="outline">
                      <Trans>Required to close</Trans>
                    </Badge>
                  )}
                  <RowMenu
                    name={f.name}
                    actions={moves(
                      fields.map((x) => x.id),
                      f.id,
                      move.mutate,
                      move.isPending
                    )}
                  />
                </>
              ),
            }))}
            remove={removal}
          />
          {add}
        </>
      )}
      <ErrorAlert error={move.error} />
      {editing && (
        <FieldDialog
          object={object}
          remove={removal}
          field={editing === "new" ? undefined : editing}
          position={Math.min(10000, Math.max(-STEP, ...fields.map((f) => f.position)) + STEP)}
          onClose={() => setEditing(null)}
        />
      )}
    </SettingsPart>
  )
}

export function FieldsPage() {
  const fields = useCustomFields()
  return (
    <SettingsPage part="fields" list>
      <Loaded query={fields}>
        {(data) =>
          (["conversation", "contact"] as const).map((object) => (
            <Fields
              key={object}
              object={object}
              fields={data.filter((f) => f.object === object).toSorted(byPosition)}
            />
          ))
        }
      </Loaded>
    </SettingsPage>
  )
}
