import { Trans, useLingui } from "@lingui/react/macro"
import { LayoutTemplateIcon, PaperclipIcon, SmileIcon, SparklesIcon, ZapIcon } from "lucide-react"
import { Suspense, useState } from "react"

import { PopoverButton } from "@/components/PopoverButton"
import { InputGroupButton } from "@/components/ui/input-group"
import type { ReplyChoice } from "@/features/conversation/composer/choices"
import type { Reply } from "@/features/conversation/composer/useReply"
import { useCurrent } from "@/features/conversation/current"
import type { HelpOption } from "@/features/help/queries"
import { lazy } from "@/lib/lazy"
import { alt, SHORTCUTS } from "@/lib/shortcuts"

const EmojiPanel = lazy(() => import("@/features/conversation/composer/EmojiPanel"))

const InsertMenu = lazy(() =>
  import("@/features/conversation/composer/InsertMenu").then((m) => ({ default: m.InsertMenu }))
)
const InternalArticle = lazy(() =>
  import("@/features/conversation/composer/InternalArticle").then((m) => ({ default: m.InternalArticle }))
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
  onText,
  onDone,
}: {
  inboxId: string
  reply: Reply
  tool: Tool
  onTool: (tool: Tool) => void
  onFiles: () => void
  onEmoji: (emoji: string) => void
  onPick: (r: ReplyChoice) => void
  onText: (text: string) => void
  onDone: () => void
}) {
  const { t } = useLingui()
  const { ai } = useCurrent()
  const { fields, set, note } = reply
  const [reading, setReading] = useState<HelpOption | null>(null)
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
          onRead={(a) => {
            onTool(null)
            setReading(a)
          }}
          onPick={onPick}
        />
      </ToolPopover>
      {ai.offered && !note && (
        <InputGroupButton
          size="sm"
          title={`${t`Draft with AI`} (${SHORTCUTS.draftWithAi})`}
          aria-label={t`Draft with AI`}
          disabled={ai.writing}
          onClick={ai.request}
        >
          <SparklesIcon />
          <span className="max-sm:hidden">
            <Trans>Draft with AI</Trans>
          </span>
        </InputGroupButton>
      )}
      {reading && (
        <Suspense fallback={null}>
          <InternalArticle
            inboxId={inboxId}
            option={reading}
            onInsert={(text) => {
              setReading(null)
              onText(text)
            }}
            onClose={() => {
              setReading(null)
              onDone()
            }}
          />
        </Suspense>
      )}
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
