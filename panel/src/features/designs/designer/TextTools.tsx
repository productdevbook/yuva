import { useLingui } from "@lingui/react/macro"
import type { Editor } from "@tiptap/core"
import { useEditorState } from "@tiptap/react"
import {
  BoldIcon,
  CodeIcon,
  ItalicIcon,
  ListIcon,
  ListOrderedIcon,
  RemoveFormattingIcon,
  StrikethroughIcon,
  UnderlineIcon,
} from "lucide-react"

import { Separator } from "@/components/ui/separator"
import { Toggle } from "@/components/ui/toggle"
import { useActiveEditor } from "@/features/designs/designer/activeEditor"
import { LinkPicker } from "@/features/designs/designer/LinkPicker"
import { MergePicker } from "@/features/designs/designer/MergePicker"
import { mod } from "@/lib/shortcuts"

export function TextTools({ owner }: { owner: string | null }) {
  const { t } = useLingui()
  const current = useActiveEditor()
  const active = current && current.owner === owner ? current : null
  const editor = active?.editor ?? null
  const marks = !!active && active.mode !== "plain"
  const lists = active?.mode === "rich"
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      ["bold", "italic", "underline", "strike", "code", "bulletList", "orderedList"].filter((x) => e?.isActive(x)),
  })
  const tool = (name: string, label: string, icon: React.ReactNode, enabled: boolean, run: (e: Editor) => void) => (
    <Toggle
      key={name}
      size="sm"
      aria-label={label}
      title={label}
      pressed={!!on?.includes(name)}
      disabled={!enabled}
      onMouseDown={(e) => e.preventDefault()}
      onPressedChange={() => editor && run(editor)}
    >
      {icon}
    </Toggle>
  )
  return (
    <div
      role="toolbar"
      aria-label={t`Text formatting`}
      className="flex h-11 shrink-0 items-center gap-0.5 overflow-x-auto border-b px-2"
    >
      {tool("bold", `${t`Bold`} (${mod} B)`, <BoldIcon />, marks, (e) => e.chain().focus().toggleBold().run())}
      {tool("italic", `${t`Italic`} (${mod} I)`, <ItalicIcon />, marks, (e) => e.chain().focus().toggleItalic().run())}
      {tool("underline", `${t`Underline`} (${mod} U)`, <UnderlineIcon />, marks, (e) =>
        e.chain().focus().toggleUnderline().run()
      )}
      {tool("strike", t`Strikethrough`, <StrikethroughIcon />, marks, (e) => e.chain().focus().toggleStrike().run())}
      {tool("code", t`Code`, <CodeIcon />, marks, (e) => e.chain().focus().toggleCode().run())}
      <LinkPicker editor={editor} disabled={!marks} />
      <Separator orientation="vertical" className="mx-1 h-5! self-center!" />
      {tool("bulletList", t`Bulleted list`, <ListIcon />, lists, (e) => e.chain().focus().toggleBulletList().run())}
      {tool("orderedList", t`Numbered list`, <ListOrderedIcon />, lists, (e) =>
        e.chain().focus().toggleOrderedList().run()
      )}
      {tool("clear", t`Clear formatting`, <RemoveFormattingIcon />, marks, (e) =>
        e.chain().focus().unsetAllMarks().run()
      )}
      <Separator orientation="vertical" className="mx-1 h-5! self-center!" />
      <MergePicker
        disabled={!active}
        onPick={(field, fallback) =>
          editor?.chain().focus().insertContent({ type: "mergeField", attrs: { field, fallback } }).run()
        }
      />
    </div>
  )
}
