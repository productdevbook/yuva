import {
  Columns2Icon,
  HeadingIcon,
  ImageIcon,
  MessageSquareTextIcon,
  MinusIcon,
  MousePointerClickIcon,
  MoveVerticalIcon,
  PanelBottomIcon,
  Share2Icon,
  SquareDashedIcon,
  TextIcon,
} from "lucide-react"

import type { BlockType } from "@/features/designs/doc"

const ICONS: Record<BlockType, typeof TextIcon> = {
  section: SquareDashedIcon,
  columns: Columns2Icon,
  heading: HeadingIcon,
  text: TextIcon,
  image: ImageIcon,
  button: MousePointerClickIcon,
  divider: MinusIcon,
  spacer: MoveVerticalIcon,
  social: Share2Icon,
  footer: PanelBottomIcon,
  message: MessageSquareTextIcon,
}

export function BlockIcon({ type }: { type: BlockType }) {
  const Icon = ICONS[type]
  return <Icon className="size-4 shrink-0" aria-hidden />
}
