import { useLingui } from "@lingui/react/macro"
import { LayoutTemplateIcon, PaperclipIcon, SmileIcon, ZapIcon } from "lucide-react"

import { PopoverButton } from "@/components/PopoverButton"
import { InputGroupButton } from "@/components/ui/input-group"
import type { ReplyChoice } from "@/features/conversation/composer/choices"
import type { Reply } from "@/features/conversation/composer/useReply"
import { lazy } from "@/lib/lazy"
import { alt, SHORTCUTS } from "@/lib/shortcuts"

const EmojiPanel = lazy(() => import("@/features/conversation/composer/EmojiPanel"))

const InsertMenu = lazy(() =>
  import("@/features/conversation/composer/InsertMenu").then((m) => ({ default: m.InsertMenu }))
)
const DesignMenu = lazy(() =>
  import("@/features/conversation/composer/DesignMenu").then((m) => ({ default: m.DesignMenu }))
)

export type Tool = "emoji" | "design" | "insert" | "article" | null

export function ToolPopover({
  label,
  keys,
  icon,
  open,
  onOpenChange,
  flush,
  className,
  children,
}: {
  label: string
  keys: string
  icon: React.ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
  flush?: boolean
  className?: string
  children: React.ReactNode
}) {
  return (
    <PopoverButton
      open={open}
      onOpenChange={onOpenChange}
      side="top"
      align="start"
      className={flush ? "w-80 p-0" : "w-80"}
      button={
        <InputGroupButton size="icon-sm" className={className} aria-label={label} title={`${label} (${keys})`}>
          {icon}
        </InputGroupButton>
      }
    >
      {children}
    </PopoverButton>
  )
}

export function Tools({
  inboxId,
  reply,
  tool,
  onTool,
  onFiles,
  onEmoji,
  onPick,
  onDone,
}: {
  inboxId: string
  reply: Reply
  tool: Tool
  onTool: (tool: Tool) => void
  onFiles: () => void
  onEmoji: (emoji: string) => void
  onPick: (r: ReplyChoice) => void
  onDone: () => void
}) {
  const { t } = useLingui()
  const { fields, set, note } = reply
  return (
    <>
      <InputGroupButton
        size="icon-sm"
        aria-label={t`Attach files`}
        title={`${t`Attach files`} (${SHORTCUTS.attach})`}
        onClick={onFiles}
      >
        <PaperclipIcon />
      </InputGroupButton>
      <ToolPopover
        label={t`Emoji`}
        className="max-sm:hidden"
        keys={SHORTCUTS.emoji}
        icon={<SmileIcon />}
        open={tool === "emoji"}
        onOpenChange={(o) => onTool(o ? "emoji" : null)}
      >
        <EmojiPanel onPick={onEmoji} />
      </ToolPopover>
      <ToolPopover
        label={t`Canned reply, macro or help article`}
        keys={SHORTCUTS.insert}
        icon={<ZapIcon />}
        open={tool === "insert" || tool === "article"}
        onOpenChange={(o) => onTool(o ? "insert" : null)}
        flush
      >
        <InsertMenu
          inboxId={inboxId}
          articlesOnly={tool === "article"}
          articles={note || reply.kept.length > 0 ? undefined : fields.articles}
          onArticle={(a) => {
            set((f) => ({ articles: [...f.articles, a] }))
            onDone()
          }}
          onPick={onPick}
        />
      </ToolPopover>
      {reply.designable && (
        <ToolPopover
          label={t`Send in an e-mail design`}
          keys={`${alt} D`}
          icon={<LayoutTemplateIcon />}
          open={tool === "design"}
          onOpenChange={(o) => onTool(o ? "design" : null)}
          flush
        >
          <DesignMenu
            inboxId={inboxId}
            onPick={(design) => {
              set({ design })
              onDone()
            }}
          />
        </ToolPopover>
      )}
    </>
  )
}
