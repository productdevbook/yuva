import { Trans, useLingui } from "@lingui/react/macro"
import { EmojiPicker } from "frimousse"

import { buttonVariants } from "@/components/ui/button"
import { InputGroup } from "@/components/ui/input-group"

export default function EmojiPanel({ onPick }: { onPick: (emoji: string) => void }) {
  const { t } = useLingui()
  return (
    <EmojiPicker.Root
      locale="en"
      emojibaseUrl="/emojibase"
      columns={8}
      onEmojiSelect={({ emoji }) => onPick(emoji)}
      className="isolate flex h-80 w-full flex-col gap-2"
    >
      <InputGroup>
        <EmojiPicker.Search
          data-slot="input-group-control"
          name="emoji-search"
          autoFocus
          placeholder={t`Search emoji (in English)`}
          aria-label={t`Search emoji`}
          className="w-full px-2.5 text-sm outline-none"
        />
      </InputGroup>
      <EmojiPicker.Viewport className="relative min-h-0 flex-1 outline-none">
        <EmojiPicker.Loading className="text-sm text-muted-foreground">
          <Trans>Loading…</Trans>
        </EmojiPicker.Loading>
        <EmojiPicker.Empty className="text-sm text-muted-foreground">
          <Trans>No emoji found.</Trans>
        </EmojiPicker.Empty>
        <EmojiPicker.List
          components={{
            CategoryHeader: ({ category, ...props }) => (
              <div className="bg-popover py-1 text-xs text-muted-foreground" {...props}>
                {category.label}
              </div>
            ),
            Emoji: ({ emoji, ...props }) => (
              <button
                className={buttonVariants({ variant: emoji.isActive ? "secondary" : "ghost", size: "icon" })}
                {...props}
              >
                {emoji.emoji}
              </button>
            ),
          }}
        />
      </EmojiPicker.Viewport>
    </EmojiPicker.Root>
  )
}
