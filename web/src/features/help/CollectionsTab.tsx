import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core"
import { Trans, useLingui } from "@lingui/react/macro"
import {
  ArrowDownIcon,
  ArrowUpIcon,
  FolderPlusIcon,
  FoldersIcon,
  GripVerticalIcon,
  MoreHorizontalIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react"
import { useState } from "react"

import { Segmented, useConfirm } from "@/components/common"
import { FormGrid, FormPage } from "@/components/common/FormPage"
import { EmptyView } from "@/components/common/EmptyView"
import { ListRow } from "@/components/common/ListRow"
import { ListSkeleton } from "@/components/common/ListSkeleton"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ICON_COMPONENTS } from "@/features/help/icons"
import { useCollectionMutations, useHelpCollections } from "@/features/help/queries"
import { collectionName, ErrorLine, HELP_ICONS, useIconText, useLocaleName } from "@/features/help/text"
import { ChoiceSelect, Field } from "@/components/common/FormParts"
import type { HelpCenter, HelpCollection, HelpCollectionTranslationInput, HelpIcon } from "@/lib/api"
import { cn } from "@/lib/utils"

type Moves = { id: string; position: number; parent_id?: string | null }[]

function siblings(all: HelpCollection[], parent: string | undefined) {
  return all.filter((c) => c.parent_id === parent).sort((a, b) => a.position - b.position || a.number - b.number)
}

function renumber(list: HelpCollection[], parent?: string | null): Moves {
  return list.flatMap((c, i) =>
    c.position !== i || (parent !== undefined && (c.parent_id ?? null) !== parent)
      ? [{ id: c.id, position: i, ...(parent !== undefined ? { parent_id: parent } : {}) }]
      : []
  )
}

function CollectionForm({
  center,
  all,
  edit,
  parentId,
  onClose,
}: {
  center: HelpCenter
  all: HelpCollection[]
  edit?: HelpCollection
  parentId?: string
  onClose: () => void
}) {
  const { t } = useLingui()
  const localeName = useLocaleName()
  const iconText = useIconText()
  const m = useCollectionMutations(center.id)
  const [locale, setLocale] = useState(center.default_locale)
  const [text, setText] = useState<Record<string, { name: string; description: string }>>(() =>
    Object.fromEntries(
      center.locales.map((l) => [
        l,
        { name: edit?.translations[l]?.name ?? "", description: edit?.translations[l]?.description ?? "" },
      ])
    )
  )
  const [icon, setIcon] = useState<HelpIcon | "">(edit?.icon ?? "")
  const [parent, setParent] = useState(edit ? (edit.parent_id ?? "") : (parentId ?? ""))
  const hasChildren = !!edit && all.some((c) => c.parent_id === edit.id)
  const parents = all.filter((c) => !c.parent_id && c.id !== edit?.id)
  const filled = center.locales.filter((l) => text[l].name.trim())
  const ok = filled.length > 0
  const pending = m.create.isPending || m.update.isPending
  const cur = text[locale]
  const patchText = (v: Partial<{ name: string; description: string }>) =>
    setText((all) => ({ ...all, [locale]: { ...all[locale], ...v } }))

  const submit = () => {
    if (!ok) return
    const translations: Record<string, HelpCollectionTranslationInput> = {}
    for (const l of filled) translations[l] = { name: text[l].name.trim(), description: text[l].description.trim() }
    if (edit) {
      const remove_locales = Object.keys(edit.translations).filter((l) => !translations[l])
      m.update.mutate(
        {
          id: edit.id,
          body: {
            translations,
            remove_locales: remove_locales.length ? remove_locales : undefined,
            icon: icon || null,
            ...(parent !== (edit.parent_id ?? "") ? { parent_id: parent || null } : {}),
          },
        },
        { onSuccess: onClose }
      )
    } else {
      m.create.mutate(
        {
          translations,
          icon: icon || undefined,
          parent_id: parent || undefined,
          position: siblings(all, parent || undefined).length,
        },
        { onSuccess: onClose }
      )
    }
  }

  return (
    <FormPage
      inline
      title={edit ? <Trans>Edit collection</Trans> : <Trans>New collection</Trans>}
      description={
        <Trans>A group of articles. Name it in each language you publish; one name is enough to start.</Trans>
      }
      submit={edit ? <Trans>Save</Trans> : <Trans>Create collection</Trans>}
      ready={ok}
      busy={pending}
      error={m.create.error ?? m.update.error}
      onSubmit={submit}
      onCancel={onClose}
      testId="collection-form"
    >
      {center.locales.length > 1 && (
        <div className="-my-1 overflow-x-auto py-1">
          <Segmented
            value={locale}
            onChange={setLocale}
            label={t`Language`}
            items={center.locales.map((l) => ({
              value: l,
              label: `${localeName(l)}${text[l].name.trim() ? "" : " ·"}`,
              testId: `collection-locale-${l}`,
            }))}
          />
        </div>
      )}
      <FormGrid>
        <Field label={<Trans>Name</Trans>} htmlFor="collection-name">
          <Input
            id="collection-name"
            value={cur.name}
            maxLength={100}
            autoFocus
            placeholder={t`Getting started`}
            onChange={(e) => patchText({ name: e.target.value })}
            data-testid="collection-name"
          />
        </Field>
        {!hasChildren && parents.length > 0 && (
          <Field label={<Trans>Inside</Trans>} htmlFor="collection-parent">
            <ChoiceSelect
              id="collection-parent"
              value={parent}
              onChange={setParent}
              options={[
                ["", t`Top level`] as const,
                ...parents.map((c) => [c.id, collectionName(c, center.default_locale)] as const),
              ]}
              label={t`Inside`}
            />
          </Field>
        )}
      </FormGrid>
      <Field label={<Trans>Description</Trans>} htmlFor="collection-description">
        <Textarea
          id="collection-description"
          value={cur.description}
          maxLength={500}
          rows={2}
          onChange={(e) => patchText({ description: e.target.value })}
          data-testid="collection-description"
        />
      </Field>
      <Field label={<Trans>Icon</Trans>}>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={t`Icon`}>
          {HELP_ICONS.map((name) => {
            const Icon = ICON_COMPONENTS[name]
            const on = icon === name
            return (
              <button
                key={name}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={iconText[name]}
                title={iconText[name]}
                onClick={() => setIcon(on ? "" : name)}
                className={cn(
                  "grid size-9 place-items-center rounded-lg border text-muted-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                  on && "border-brand bg-brand-wash text-brand"
                )}
              >
                <Icon className="size-4" />
              </button>
            )
          })}
        </div>
      </Field>
    </FormPage>
  )
}

function Row({
  center,
  c,
  depth,
  index,
  count,
  onEdit,
  onAdd,
  onMove,
  onDelete,
}: {
  center: HelpCenter
  c: HelpCollection
  depth: number
  index: number
  count: number
  onEdit: () => void
  onAdd: () => void
  onMove: (dir: -1 | 1) => void
  onDelete: () => void
}) {
  const { t, i18n } = useLingui()
  const { setNodeRef: setDragRef, listeners, attributes, isDragging } = useDraggable({ id: c.id })
  const { setNodeRef: setDropRef, isOver } = useDroppable({ id: c.id })
  const Icon = c.icon ? ICON_COMPONENTS[c.icon] : FoldersIcon
  const name = collectionName(c, i18n.locale, center.default_locale)
  const missing = center.locales.filter((l) => !c.translations[l])
  return (
    <ListRow
      rowRef={setDropRef}
      depth={depth}
      className={cn(isOver && "bg-row-selected", isDragging && "opacity-50")}
      testId="help-collection-row"
      icon={
        <button
          ref={setDragRef}
          type="button"
          className="-ms-1 grid size-6 cursor-grab touch-none place-items-center rounded-md text-muted-foreground outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
          aria-label={t`Move ${name}. Drag, or press Alt with the arrow keys.`}
          {...attributes}
          {...listeners}
          onKeyDown={(e) => {
            if (!e.altKey || (e.key !== "ArrowUp" && e.key !== "ArrowDown")) return
            e.preventDefault()
            onMove(e.key === "ArrowUp" ? -1 : 1)
          }}
        >
          <GripVerticalIcon aria-hidden className="size-3.5" />
        </button>
      }
      title={
        <span className="inline-flex min-w-0 items-center gap-2">
          <Icon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="truncate">{name}</span>
        </span>
      }
      secondary={
        missing.length > 0 &&
        center.locales.length > 1 && (
          <>
            {missing.map((l) => l.toUpperCase()).join(" ")} <Trans>not named</Trans>
          </>
        )
      }
      meta={
        <span className="tabular-nums" title={t`Articles in this collection`}>
          {c.article_count}
        </span>
      }
      action={
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="plain" size="icon-bar" aria-label={t`More for ${name}`} />}
            data-testid="help-collection-menu"
          >
            <MoreHorizontalIcon aria-hidden />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={onEdit}>
              <PencilIcon />
              <Trans>Edit</Trans>
            </DropdownMenuItem>
            {depth === 0 && (
              <DropdownMenuItem onClick={onAdd}>
                <FolderPlusIcon />
                <Trans>Add a sub-collection</Trans>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem disabled={index === 0} onClick={() => onMove(-1)}>
              <ArrowUpIcon />
              <Trans>Move up</Trans>
            </DropdownMenuItem>
            <DropdownMenuItem disabled={index === count - 1} onClick={() => onMove(1)}>
              <ArrowDownIcon />
              <Trans>Move down</Trans>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <Trash2Icon />
              <Trans>Delete</Trans>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      }
    />
  )
}

export type CollectionFormState = { edit?: HelpCollection; parentId?: string } | null

export function CollectionsTab({
  center,
  form,
  onForm,
}: {
  center: HelpCenter
  form: CollectionFormState
  onForm: (f: CollectionFormState) => void
}) {
  const { i18n } = useLingui()
  const query = useHelpCollections(center.id)
  const m = useCollectionMutations(center.id)
  const [confirm, dialog] = useConfirm()
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const all = query.data ?? []
  const tops = siblings(all, undefined)
  const setDialog = onForm

  const reorder = (moves: Moves) => moves.length > 0 && m.reorder.mutate(moves)

  const move = (c: HelpCollection, dir: -1 | 1) => {
    const group = siblings(all, c.parent_id)
    const from = group.findIndex((x) => x.id === c.id)
    const to = from + dir
    if (to < 0 || to >= group.length) return
    const next = [...group]
    next.splice(to, 0, next.splice(from, 1)[0])
    reorder(renumber(next))
  }

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const a = all.find((c) => c.id === active.id)
    const o = all.find((c) => c.id === over.id)
    if (!a || !o) return
    if ((a.parent_id ?? null) === (o.parent_id ?? null)) {
      const group = siblings(all, a.parent_id)
      const next = [...group]
      next.splice(
        group.findIndex((x) => x.id === o.id),
        0,
        next.splice(
          group.findIndex((x) => x.id === a.id),
          1
        )[0]
      )
      reorder(renumber(next))
      return
    }
    if (siblings(all, a.id).length > 0) return
    const parent = o.parent_id ?? o.id
    const group = siblings(all, parent).filter((x) => x.id !== a.id)
    const next = [...group]
    next.splice(o.parent_id ? group.findIndex((x) => x.id === o.id) : group.length, 0, a)
    const old = siblings(all, a.parent_id).filter((x) => x.id !== a.id)
    reorder([...renumber(next, parent), ...renumber(old)])
  }

  const remove = (c: HelpCollection) => {
    const name = collectionName(c, i18n.locale, center.default_locale)
    confirm({
      title: <Trans>Delete {name}?</Trans>,
      description: (
        <Trans>Its articles stay, with no collection. Its sub-collections become top-level collections.</Trans>
      ),
      confirm: <Trans>Delete collection</Trans>,
      run: () => m.remove.mutate(c.id),
    })
  }

  return (
    <div className="flex min-w-0 flex-col" data-testid="help-collections">
      {form && (
        <div className="px-4 pt-3 phone:px-3">
          <CollectionForm
            key={form.edit?.id ?? form.parentId ?? "new"}
            center={center}
            all={all}
            edit={form.edit}
            parentId={form.parentId}
            onClose={() => setDialog(null)}
          />
        </div>
      )}
      <ErrorLine error={query.error ?? m.reorder.error ?? m.remove.error} className="px-4 pt-3 phone:px-3" />
      {query.isPending ? (
        <div aria-busy>
          <ListSkeleton rows={4} />
        </div>
      ) : all.length === 0 ? (
        <EmptyView
          testId="help-collections-empty"
          title={<Trans>No collections yet</Trans>}
          text={<Trans>Articles can stay without one.</Trans>}
          action={
            !form && (
              <Button variant="line" size="bar" onClick={() => setDialog({})}>
                <Trans>New collection</Trans>
              </Button>
            )
          }
        />
      ) : (
        <DndContext sensors={sensors} onDragEnd={onDragEnd}>
          <ul className="m-0 flex list-none flex-col p-0" data-testid="list">
            {tops.flatMap((top, i) => [
              <Row
                key={top.id}
                center={center}
                c={top}
                depth={0}
                index={i}
                count={tops.length}
                onEdit={() => setDialog({ edit: top })}
                onAdd={() => setDialog({ parentId: top.id })}
                onMove={(d) => move(top, d)}
                onDelete={() => remove(top)}
              />,
              ...siblings(all, top.id).map((sub, j, subs) => (
                <Row
                  key={sub.id}
                  center={center}
                  c={sub}
                  depth={1}
                  index={j}
                  count={subs.length}
                  onEdit={() => setDialog({ edit: sub })}
                  onAdd={() => undefined}
                  onMove={(d) => move(sub, d)}
                  onDelete={() => remove(sub)}
                />
              )),
            ])}
          </ul>
        </DndContext>
      )}
      <p className="m-0 px-4 pt-3 text-caption text-muted-foreground phone:px-3">
        <Trans>
          Group articles so visitors can browse. A collection can hold one level of sub-collections. Drag to change the
          order.
        </Trans>
      </p>
      {dialog}
    </div>
  )
}
