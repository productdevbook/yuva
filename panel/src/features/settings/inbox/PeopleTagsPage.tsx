import { Trans, useLingui } from "@lingui/react/macro"
import { PlusIcon } from "lucide-react"
import { useState } from "react"
import { Link } from "@hamur/adapter-react"

import { ConfirmButton, EditorRow, RowButton } from "@/components/SettingsBlocks"
import { Card, CardRow, CardSearch, CardStack, SaveCard } from "@/components/SettingsCard"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { TagChip } from "@/features/contact/TagChips"
import { COLORS, ColorField } from "@/features/settings/ColorField"
import { TextField } from "@/features/settings/inputs"
import { Loaded } from "@/features/settings/Loaded"
import { useChange } from "@/features/settings/queries"
import { SettingsPage } from "@/features/settings/SettingsPage"
import { useReturnFocus } from "@/hooks/use-return-focus"
import { api, ApiError, unwrap, type ContactTag } from "@/lib/api"
import { changesOf } from "@/lib/changes"
import { keys } from "@/lib/keys"
import { useSession } from "@/lib/session"
import { useContactTags } from "@/lib/workspace"

const MAX_TAGS = 200

function useTagForm(tags: ContactTag[], tag?: ContactTag) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const [from] = useState({ name: tag?.name ?? "", color: tag?.color ?? COLORS[6] })
  const [name, setName] = useState(from.name)
  const [color, setColor] = useState(from.color)
  const save = useChange(
    (body: { name: string; color: string }): Promise<unknown> =>
      tag
        ? unwrap(
            api.PATCH("/v1/contact-tags/{tagId}", { params: { path: { tagId: tag.id } }, body: changesOf(body, from) })
          )
        : unwrap(api.POST("/v1/contact-tags", { body })),
    keys.contactTags(ws)
  )
  const typed = name.trim()
  const code = save.error instanceof ApiError ? save.error.code : undefined
  const taken =
    tags.some((x) => x.id !== tag?.id && x.name.toLowerCase() === typed.toLowerCase()) ||
    (code === "tag_taken" && save.variables?.name === typed)
  return {
    changed: typed !== from.name || color !== from.color,
    ready: !!typed && !taken,
    saving: save.isPending,
    error:
      code === "tag_taken"
        ? undefined
        : code === "limit_reached"
          ? t`A workspace has at most ${MAX_TAGS} tags. Delete one you no longer use.`
          : save.error,
    submit: (onSuccess: () => void) => save.mutate({ name: typed, color }, { onSuccess }),
    fields: (
      <>
        <TextField
          id={`${tag?.id ?? "new-tag"}-name`}
          label={<Trans>Name</Trans>}
          autoFocus
          maxLength={64}
          className="max-w-sm"
          value={name}
          error={taken && <Trans>Another tag already has this name.</Trans>}
          onChange={setName}
        />
        <ColorField
          id={`${tag?.id ?? "new-tag"}-color`}
          label={<Trans>Color</Trans>}
          value={color}
          onChange={setColor}
        />
      </>
    ),
  }
}

function NewTag({ tags, onClose }: { tags: ContactTag[]; onClose: () => void }) {
  useReturnFocus()
  const form = useTagForm(tags)
  return (
    <SaveCard
      title={<Trans>New tag</Trans>}
      changed
      ready={form.ready}
      saving={form.saving}
      error={form.error}
      submit={<Trans>Add tag</Trans>}
      onCancel={onClose}
      onSave={() => form.submit(onClose)}
    >
      {form.fields}
    </SaveCard>
  )
}

function EditTag({ tag, tags, onClose }: { tag: ContactTag; tags: ContactTag[]; onClose: () => void }) {
  const { t } = useLingui()
  const { workspaceId: ws } = useSession()
  const form = useTagForm(tags, tag)
  const remove = useChange(
    () => unwrap(api.DELETE("/v1/contact-tags/{tagId}", { params: { path: { tagId: tag.id } } })),
    keys.contactTags(ws),
    keys.contactSearch(ws),
    keys.views(ws)
  )
  return (
    <EditorRow
      label={<TagChip tag={tag} />}
      changed={form.changed}
      ready={form.changed && form.ready}
      saving={form.saving}
      error={form.error}
      onCancel={onClose}
      onSave={() => form.submit(onClose)}
      remove={
        <ConfirmButton
          variant="ghost"
          title={t`Delete the tag ${tag.name}?`}
          description={
            <Trans>
              It is taken off everyone and out of saved views. Rules that name it fail, and broadcasts whose audience
              names it are not sent until you change them.
            </Trans>
          }
          confirm={<Trans>Delete</Trans>}
          run={() => remove.mutateAsync()}
        >
          <Trans>Delete…</Trans>
        </ConfirmButton>
      }
    >
      {form.fields}
    </EditorRow>
  )
}

export function PeopleTagsPage() {
  const { t, i18n } = useLingui()
  const tags = useContactTags()
  const [open, setOpen] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const total = tags.data?.length
  const close = () => setOpen(null)
  return (
    <SettingsPage
      part="people-tags"
      meta={
        total !== undefined && <Badge variant="secondary">{new Intl.NumberFormat(i18n.locale).format(total)}</Badge>
      }
      intro={<Trans>Tags describe people, such as VIP or partner. Customers never see them.</Trans>}
      actions={
        <Button onClick={() => setOpen("new")}>
          <PlusIcon data-icon="inline-start" />
          <Trans>New tag</Trans>
        </Button>
      }
    >
      <Loaded query={tags}>
        {(rows) => {
          const q = query.trim().toLowerCase()
          const shown = rows.filter((x) => !q || x.name.toLowerCase().includes(q))
          return (
            <CardStack>
              {open === "new" && <NewTag tags={rows} onClose={close} />}
              <Card bare>
                {rows.length > 8 && (
                  <CardSearch label={t`Search tags`} value={query} onChange={setQuery} count={shown.length} />
                )}
                {rows.length === 0 && (
                  <CardRow className="justify-center text-muted-foreground">
                    <Trans>No tags yet</Trans>
                  </CardRow>
                )}
                {shown.map((x) =>
                  open === x.id ? (
                    <EditTag key={x.id} tag={x} tags={rows} onClose={close} />
                  ) : (
                    <CardRow key={x.id}>
                      <div className="flex min-w-0 flex-1">
                        <TagChip tag={x} />
                      </div>
                      <Link
                        to={`/contacts?tag_id=${x.id}`}
                        className="shrink-0 text-[13px] text-muted-foreground hover:text-foreground hover:underline"
                      >
                        <Trans>People</Trans>
                      </Link>
                      <RowButton aria-label={t`Edit ${x.name}`} onClick={() => setOpen(x.id)}>
                        <Trans>Edit</Trans>
                      </RowButton>
                    </CardRow>
                  )
                )}
                {rows.length > 0 && shown.length === 0 && (
                  <CardRow className="justify-center text-muted-foreground">
                    <Trans>Nothing found</Trans>
                  </CardRow>
                )}
              </Card>
            </CardStack>
          )
        }}
      </Loaded>
    </SettingsPage>
  )
}
