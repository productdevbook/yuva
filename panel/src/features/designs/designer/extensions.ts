import { Node } from "@tiptap/core"
import { Placeholder } from "@tiptap/extensions"
import { StarterKit } from "@tiptap/starter-kit"

import type { EditorMode } from "@/features/designs/designer/activeEditor"
import { KeepMarks } from "@/features/designs/designer/keepMarks"
import { MergeField } from "@/features/designs/designer/mergeField"
import { validUrl } from "@/features/designs/doc"
import { canonical, plainText, stripParagraph, textWithChips, withChips } from "@/features/designs/rich"

const SingleLine = Node.create({ name: "doc", topNode: true, content: "paragraph" })

const LINK = {
  openOnClick: false,
  autolink: false,
  linkOnPaste: true,
  HTMLAttributes: { target: null, rel: null, class: null },
  protocols: ["mailto", "tel"],
  isAllowedUri: (url: string) => validUrl(url),
}

export function extensionsFor(mode: EditorMode, placeholder: string) {
  const list = mode === "rich" ? undefined : false
  const mark = mode === "plain" ? false : undefined
  return [
    StarterKit.configure({
      document: list,
      heading: false,
      blockquote: false,
      codeBlock: false,
      horizontalRule: false,
      undoRedo: false,
      dropcursor: false,
      gapcursor: false,
      trailingNode: false,
      bulletList: list,
      orderedList: list,
      listItem: list,
      listKeymap: list,
      hardBreak: mark,
      bold: mark,
      italic: mark,
      underline: mark,
      strike: mark,
      code: mark,
      link: mode === "plain" ? false : LINK,
    }),
    ...(mode === "rich" ? [] : [SingleLine]),
    MergeField,
    Placeholder.configure({ placeholder }),
    KeepMarks,
  ]
}

export function toEditor(value: string, mode: EditorMode) {
  if (mode === "plain") return textWithChips(value)
  if (mode === "inline") return `<p>${withChips(canonical(value, true))}</p>`
  return withChips(canonical(value)) || "<p></p>"
}

export function fromEditor(html: string, mode: EditorMode) {
  if (mode === "plain") return plainText(html)
  if (mode === "inline") return stripParagraph(html)
  return canonical(html)
}
