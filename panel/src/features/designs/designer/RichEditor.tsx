import { EditorContent, useEditor } from "@tiptap/react"
import { useEffect, useMemo, useRef, useState } from "react"

import { clearActiveEditor, setActiveEditor, type EditorMode } from "@/features/designs/designer/activeEditor"
import { extensionsFor, fromEditor, toEditor } from "@/features/designs/designer/extensions"
import { keepMarksKey } from "@/features/designs/designer/keepMarks"
import { useLatest } from "@/hooks/use-latest"

const PLACEHOLDER =
  "min-w-0 cursor-text [&_.is-editor-empty:first-child]:before:pointer-events-none [&_.is-editor-empty:first-child]:before:float-start [&_.is-editor-empty:first-child]:before:h-0 [&_.is-editor-empty:first-child]:before:opacity-50 [&_.is-editor-empty:first-child]:before:content-[attr(data-placeholder)]"

export function RichEditor({
  value,
  onChange,
  mode,
  owner,
  placeholder = "",
  label,
  readOnly,
  keepMarks = false,
}: {
  value: string
  onChange?: (v: string) => void
  mode: EditorMode
  owner: string
  placeholder?: string
  label: string
  readOnly?: boolean
  keepMarks?: boolean
}) {
  const last = useRef(value)
  const change = useLatest(onChange)
  const extensions = useMemo(() => extensionsFor(mode, placeholder), [mode, placeholder])
  const [content] = useState(() => toEditor(value, mode))
  const editorProps = useMemo(() => ({ attributes: { "aria-label": label, class: "outline-none" } }), [label])
  const editor = useEditor({
    extensions,
    content,
    editable: !readOnly,
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps,
    onUpdate: ({ editor: e }) => {
      const next = fromEditor(e.getHTML(), mode)
      if (next === last.current) return
      last.current = next
      change.current?.(next)
    },
    onFocus: ({ editor: e }) => setActiveEditor({ editor: e, mode, owner }),
  })
  useEffect(() => {
    if (value === last.current) return
    last.current = value
    editor.commands.setContent(toEditor(value, mode), { emitUpdate: false })
  }, [editor, value, mode])
  useEffect(() => {
    editor.view.dispatch(editor.state.tr.setMeta(keepMarksKey, keepMarks))
  }, [editor, keepMarks])
  useEffect(() => {
    editor.setEditable(!readOnly, false)
  }, [editor, readOnly])
  useEffect(() => () => clearActiveEditor(owner), [owner])
  return <EditorContent editor={editor} className={PLACEHOLDER} />
}
