import { useLingui } from "@lingui/react/macro"
import { useMemo, useState } from "react"

import { derivedDark } from "@/features/designs/colors"
import { clearActiveEditor } from "@/features/designs/designer/activeEditor"
import type { Designer, DropTarget } from "@/features/designs/designer/context"
import type { useHistory } from "@/features/designs/designer/history"
import {
  countBlocks,
  duplicateBlock,
  findBlock,
  hasMessageBlock,
  imageIds,
  insertBlock,
  insertNear,
  MAX_BLOCKS,
  nudge,
  removeBlock,
  updateBlock,
  walk,
  type Block,
  type BlockType,
  type Doc,
} from "@/features/designs/doc"
import { useImageMap } from "@/features/designs/designQueries"
import { makeBlock } from "@/features/designs/newBlock"
import { localized, missing, setTranslatedText, withText } from "@/features/designs/versions"
import type { EmailDesignIssue } from "@/lib/api"
import { useLanguageName } from "@/lib/format"
import { toast } from "@/lib/toast"

export function showBlock(id: string, block: "nearest" | "center" = "nearest") {
  requestAnimationFrame(() =>
    document.querySelector(`[data-block="${id}"]`)?.scrollIntoView({ block, behavior: "smooth" })
  )
}

export function versionOf(i: EmailDesignIssue) {
  return /^translations\.([^.]+)/.exec(i.field ?? "")?.[1] ?? null
}

export function useDesignEditing({
  history: { state, commit },
  locale,
  setLocale,
  dark,
  issues,
  openLibrary,
}: {
  history: ReturnType<typeof useHistory>
  locale: string | null
  setLocale: (tag: string | null) => void
  dark: boolean
  issues: EmailDesignIssue[]
  openLibrary: (blockId: string) => void
}) {
  const { t } = useLingui()
  const languageName = useLanguageName()
  const original = state.document
  const readOnly = original.schema !== 1
  const [picked, setPicked] = useState<string | null>(null)
  const doc = useMemo(() => localized(original, locale), [original, locale])
  const gaps = useMemo(() => new Set(locale ? missing(original, locale) : []), [original, locale])
  const images = useImageMap(useMemo(() => imageIds(doc), [doc]))
  const selected = picked && findBlock(doc, picked) ? picked : null
  const marked = useMemo(() => {
    const map = new Map<string, EmailDesignIssue[]>()
    for (const i of issues) {
      const of = versionOf(i)
      if (i.block_id && (!of || of === locale)) map.set(i.block_id, [...(map.get(i.block_id) ?? []), i])
    }
    return map
  }, [issues, locale])

  const setDoc = (fn: (d: Doc) => Doc, key?: string) => commit((s) => ({ ...s, document: fn(s.document) }), key)
  const select = (id: string | null) => {
    setPicked(id)
    if (!id) clearActiveEditor()
  }
  const refused = (adding?: Block | BlockType) => {
    const language = languageName(original.locale ?? "")
    if (readOnly) return true
    if (locale) {
      toast(t`Layout is shared by all languages. Switch to ${language} to change it.`)
      return true
    }
    if (!adding) return false
    if (countBlocks(doc) >= MAX_BLOCKS) {
      toast(t`A design can hold at most 200 blocks.`)
      return true
    }
    const message = typeof adding === "string" ? adding === "message" : hasMessageBlock({ ...doc, blocks: [adding] })
    if (message && hasMessageBlock(doc)) {
      toast(t`A design can hold one message block.`)
      return true
    }
    return false
  }

  const designer: Designer = {
    doc,
    original,
    locale,
    missing: gaps,
    locked: readOnly || !!locale,
    readOnly,
    colors: dark ? { ...derivedDark(doc.theme.colors), ...doc.theme.dark } : doc.theme.colors,
    images,
    issues: marked,
    selected,
    select,
    setLocale: (tag) => {
      setLocale(tag)
      clearActiveEditor()
    },
    setText: (id, value) =>
      setDoc(
        (d) =>
          locale ? setTranslatedText(d, locale, id, value) : updateBlock(d, id, (b: Block) => withText(b, value)),
        `text:${id}`
      ),
    setDoc,
    update: (id, patch, key) =>
      setDoc((d) => updateBlock<Block>(d, id, (b) => ({ ...b, ...patch }) as Block), key && `${key}:${id}`),
    remove: (id) => {
      if (refused()) return
      const entries = walk(doc)
      const i = entries.findIndex((e) => e.block.id === id)
      const next = entries.slice(i + 1).find((e) => !findBlock({ ...doc, blocks: [entries[i].block] }, e.block.id))
      setDoc((d) => removeBlock(d, id))
      setPicked(next?.block.id ?? entries[i - 1]?.block.id ?? null)
    },
    duplicate: (id) => {
      const source = findBlock(doc, id)
      if (!source || refused(source)) return
      const copy = duplicateBlock(doc, id)
      setDoc(() => copy.doc)
      setPicked(copy.id)
    },
    nudge: (id, by) => {
      if (!refused()) setDoc((d) => nudge(d, id, by))
    },
    openLibrary,
  }

  const add = (type: BlockType, at?: DropTarget) => {
    if (refused(type)) return
    const block = makeBlock(type, {
      heading: t`A clear heading`,
      text: t`Write what you want to tell your readers.`,
      button: t`Read more`,
      footer: t`You can reply to this mail; a person reads every answer.`,
      columnText: t`Some text for this column.`,
    })
    setDoc((d) => (at ? insertBlock(d, at.container, at.index, block) : insertNear(d, selected, block)))
    setPicked(block.id)
    if (type === "image") openLibrary(block.id)
    showBlock(block.id)
  }

  return { designer, add }
}
