import { Trans, useLingui } from "@lingui/react/macro"
import { mergeAttributes, Node } from "@tiptap/core"
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from "@tiptap/react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { FallbackField } from "@/features/designs/designer/FallbackField"
import { knownField, mergeToken } from "@/features/designs/rich"
import { useMergeFieldNames } from "@/features/designs/text"

function MergeChip({ node, updateAttributes, deleteNode, editor }: ReactNodeViewProps) {
  const { t } = useLingui()
  const names = useMergeFieldNames()
  const field = String(node.attrs.field ?? "")
  const fallback = (node.attrs.fallback as string | null) ?? ""
  const known = knownField(field)
  return (
    <NodeViewWrapper as="span">
      <Popover>
        <PopoverTrigger
          nativeButton={false}
          disabled={!editor.isEditable}
          render={
            <Badge
              contentEditable={false}
              variant={known ? "secondary" : "destructive"}
              title={known ? mergeToken(field, fallback) : t`There is no merge field called ${field}.`}
            />
          }
        >
          {names[field] ?? field}
          {fallback && ` · ${fallback}`}
        </PopoverTrigger>
        <PopoverContent align="start">
          <code className="text-xs break-all text-muted-foreground">{field}</code>
          {!known && (
            <p className="text-late">
              <Trans>There is no merge field called {field}.</Trans>
            </p>
          )}
          <FallbackField value={fallback} onChange={(v) => updateAttributes({ fallback: v || null })} />
          <Button variant="outline" size="sm" className="self-start" onClick={() => deleteNode()}>
            <Trans>Remove</Trans>
          </Button>
        </PopoverContent>
      </Popover>
    </NodeViewWrapper>
  )
}

export const MergeField = Node.create({
  name: "mergeField",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      field: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-merge-field") ?? "",
        renderHTML: (a) => ({ "data-merge-field": a.field }),
      },
      fallback: {
        default: null,
        parseHTML: (el) => el.getAttribute("data-fallback"),
        renderHTML: (a) => (a.fallback ? { "data-fallback": a.fallback } : {}),
      },
    }
  },
  parseHTML() {
    return [{ tag: "span[data-merge-field]" }]
  },
  renderHTML({ HTMLAttributes, node }) {
    return ["span", mergeAttributes(HTMLAttributes), String(node.attrs.field)]
  },
  renderText({ node }) {
    return mergeToken(String(node.attrs.field), (node.attrs.fallback as string | null) ?? undefined)
  },
  addNodeView() {
    return ReactNodeViewRenderer(MergeChip, { as: "span" })
  },
})
