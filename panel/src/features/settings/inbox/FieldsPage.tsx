import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { useState } from "react"

import { ErrorAlert } from "@/components/ErrorAlert"
import {
  Card,
  SearchRows,
  CardBody,
  CardFoot,
  CardHead,
  CardHeading,
  CardRow,
  CardStack,
} from "@/components/SettingsCard"
import { RowButton } from "@/components/SettingsBlocks"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { byPosition, useFieldTypeText } from "@/features/fields/value"
import { FieldEditor } from "@/features/settings/inbox/FieldEditor"
import { useScopeText } from "@/features/settings/inbox/InboxScope"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SortRow, SortRows } from "@/components/SortRows"
import { RowMenu, useMoveActions } from "@/features/settings/RowMenu"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { api, unwrap, type CustomField, type CustomFieldObject } from "@/lib/api"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useCustomFields } from "@/lib/workspace"

const LIMIT = 50
const STEP = 10
const COLUMNS = "grid min-w-0 flex-1 items-center gap-3 sm:grid-cols-[minmax(0,1fr)_9rem_10rem]"

function Fields({ object, fields }: { object: CustomFieldObject; fields: CustomField[] }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const types = useFieldTypeText()
  const scopeText = useScopeText()
  const moves = useMoveActions()
  const [open, setOpen] = useState<string | null>(null)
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
  const ids = fields.map((x) => x.id)
  const conversation = object === "conversation"
  const position = Math.min(10000, Math.max(-STEP, ...fields.map((f) => f.position)) + STEP)
  return (
    <Card bare>
      <CardBody>
        <CardHeading
          title={conversation ? <Trans>Conversation fields</Trans> : <Trans>Contact fields</Trans>}
          text={
            conversation ? (
              <Trans>Agents fill these in beside the thread, such as an order number.</Trans>
            ) : (
              <Trans>Values every contact can carry, such as a plan or a company size.</Trans>
            )
          }
        />
      </CardBody>
      {fields.length > 0 && (
        <CardHead>
          <div className={COLUMNS}>
            <span>
              <Trans>Name</Trans>
            </span>
            <span className="max-sm:hidden">
              <Trans>Type</Trans>
            </span>
            <span className="max-sm:hidden">
              <Trans>Key</Trans>
            </span>
          </div>
          <span className="w-24 shrink-0" />
        </CardHead>
      )}
      <SortRows ids={ids} onOrder={move.mutate}>
        <SearchRows items={fields} text={(f) => `${f.name} ${f.key}`} label={t`Search fields`}>
          {(shown) =>
            shown.map((f) =>
              open === f.id ? (
                <FieldEditor
                  key={f.id}
                  object={object}
                  field={f}
                  fields={fields}
                  position={f.position}
                  onClose={() => setOpen(null)}
                />
              ) : (
                <SortRow key={f.id} id={f.id} ids={ids} name={f.name} onOrder={move.mutate} disabled={move.isPending}>
                  {(handle) => (
                    <CardRow icon={handle}>
                      <div className={COLUMNS}>
                        <span className="flex min-w-0 flex-wrap items-center gap-2">
                          <span className="truncate font-medium" dir="auto">
                            {f.name}
                          </span>
                          {f.required_on_close && (
                            <Badge variant="outline">
                              <Trans>Required to close</Trans>
                            </Badge>
                          )}
                          {f.inbox_ids.length > 0 && <Badge variant="secondary">{scopeText(f.inbox_ids)}</Badge>}
                        </span>
                        <span className="text-[13px] text-muted-foreground">
                          {types[f.type]}
                          {f.type === "select" && (
                            <>
                              {" · "}
                              <Trans>{f.options.length} options</Trans>
                            </>
                          )}
                        </span>
                        <code className="truncate text-xs text-muted-foreground max-sm:hidden" dir="ltr">
                          {f.key}
                        </code>
                      </div>
                      <div className="flex w-24 shrink-0 items-center justify-end">
                        <RowButton onClick={() => setOpen(f.id)}>
                          <Trans>Edit</Trans>
                        </RowButton>
                        <RowMenu
                          name={f.name}
                          actions={moves(
                            fields.map((x) => x.id),
                            f.id,
                            move.mutate,
                            move.isPending
                          )}
                        />
                      </div>
                    </CardRow>
                  )}
                </SortRow>
              )
            )
          }
        </SearchRows>
      </SortRows>
      {fields.length === 0 && open !== "new" && (
        <CardRow className="justify-center text-[13px] text-muted-foreground">
          <Trans>No fields yet.</Trans>
        </CardRow>
      )}
      {open === "new" && (
        <FieldEditor object={object} fields={fields} position={position} onClose={() => setOpen(null)} />
      )}
      {move.error ? (
        <CardBody>
          <ErrorAlert error={move.error} />
        </CardBody>
      ) : null}
      <CardFoot
        note={
          conversation ? (
            <Trans>At most 50 fields. A deleted field's values are cleared from every conversation.</Trans>
          ) : (
            <Trans>At most 50 fields. Contacts keep a deleted field's values as plain attributes.</Trans>
          )
        }
      >
        {fields.length < LIMIT && open !== "new" && (
          <Button variant="outline" size="sm" className="max-sm:h-10" onClick={() => setOpen("new")}>
            <PlusIcon data-icon="inline-start" />
            <Trans>New field</Trans>
          </Button>
        )}
      </CardFoot>
    </Card>
  )
}

export function FieldsPage() {
  const fields = useCustomFields()
  return (
    <SettingsPage
      part="fields"
      meta={<Trans>Add your own details to conversations and contacts; rules and search filter by them.</Trans>}
    >
      <Loaded query={fields}>
        {(data) => (
          <CardStack>
            {(["conversation", "contact"] as const).map((object) => (
              <Fields
                key={object}
                object={object}
                fields={data.filter((f) => f.object === object).toSorted(byPosition)}
              />
            ))}
          </CardStack>
        )}
      </Loaded>
    </SettingsPage>
  )
}
