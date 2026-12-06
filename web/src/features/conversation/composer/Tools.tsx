import { useLingui } from "@lingui/react/macro"
import { PaperclipIcon, SmileIcon, ZapIcon } from "lucide-react"
import { lazy, Suspense } from "react"

import { DesignButton } from "@/components/common/DesignChoice"
import { keyLabel, SHORTCUTS } from "@/components/common/shortcuts"
import { Button } from "@/components/ui/button"
import { popupClass } from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import type { ReplyChoice } from "@/features/conversation/composer/choices"
import { InsertMenu, type InsertView } from "@/features/conversation/composer/InsertMenu"
import type { Reply } from "@/features/conversation/composer/useReply"
import { useCurrent } from "@/features/conversation/current"
import { useHelpCenters } from "@/features/help/queries"
import { cn } from "@/lib/utils"

const EmojiPanel = lazy(() => import("@/features/conversation/composer/EmojiPanel"))

export type Tool = "emoji" | "design" | InsertView | null

export function Tools({
  reply,
  tool,
  onTool,
  onFiles,
  onEmoji,
  onPick,
  onDone,
}: {
  reply: Reply
  tool: Tool
  onTool: (tool: Tool) => void
  onFiles: () => void
  onEmoji: (emoji: string) => void
  onPick: (r: ReplyChoice) => void
  onDone: () => void
}) {
  const { t } = useLingui()
  const { c } = useCurrent()
  const center = (useHelpCenters().data ?? []).find((h) => h.inbox_id === c.inbox_id)
  const { fields, set, note } = reply
  const inserting = tool === "list" || tool === "article"
  return (
    <>
      <Button
        variant="faint"
        size="icon-sm"
        aria-label={t`Attach files`}
        title={t`Attach files`}
        onClick={onFiles}
        data-testid="composer-attach"
      >
        <PaperclipIcon />
      </Button>
      <Popover open={tool === "emoji"} onOpenChange={(o) => onTool(o ? "emoji" : null)}>
        <PopoverTrigger
          render={<Button variant="faint" size="icon-sm" />}
          aria-label={t`Emoji`}
          title={t`Emoji (${SHORTCUTS.emoji})`}
          data-testid="emoji-button"
        >
          <SmileIcon />
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="start"
          className={cn(popupClass, "w-80 max-w-viewport gap-0 overflow-hidden rounded-xl p-0 ring-0")}
        >
          <Suspense fallback={<div className="h-85" />}>{tool === "emoji" && <EmojiPanel onPick={onEmoji} />}</Suspense>
        </PopoverContent>
      </Popover>
      <Popover open={inserting} onOpenChange={(o) => onTool(o ? "list" : null)}>
        <PopoverTrigger
          render={<Button variant="faint" size="icon-sm" />}
          aria-label={t`Canned reply, macro or help article`}
          title={t`Canned reply, macro or help article (${SHORTCUTS.insert})`}
          data-testid="canned-button"
        >
          <ZapIcon />
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="start"
          className={cn(popupClass, "w-90 max-w-viewport gap-0 rounded-xl p-0 ring-0")}
        >
          <InsertMenu
            view={tool === "article" ? "article" : "list"}
            onView={onTool}
            center={note ? undefined : center}
            articles={fields.articles}
            onArticle={(a) => {
              set((f) => ({
                articles:
                  f.articles.length < 3 && !f.articles.some((x) => x.id === a.id) ? [...f.articles, a] : f.articles,
              }))
              onDone()
            }}
            onPick={onPick}
          />
        </PopoverContent>
      </Popover>
      {reply.designable && (
        <DesignButton
          compact
          open={tool === "design"}
          onOpenChange={(o) => onTool(o ? "design" : null)}
          inboxId={c.inbox_id}
          conversationId={c.id}
          chosen={fields.design}
          onPick={(design) => {
            set({ design })
            onDone()
          }}
          shortcut={keyLabel(SHORTCUTS.design).join("")}
        />
      )}
    </>
  )
}
