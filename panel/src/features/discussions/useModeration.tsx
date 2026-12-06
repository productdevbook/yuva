import { Trans, useLingui } from "@lingui/react/macro"

import { useModerate, type Moderation } from "@/features/discussions/queries"
import type { DiscussionPost } from "@/lib/api"
import { useConfirm } from "@/lib/confirm"
import { useErrorText } from "@/lib/errors"
import { toast } from "@/lib/toast"

export function useModeration() {
  const { t } = useLingui()
  const errorText = useErrorText()
  const moderate = useModerate()
  const [confirm, dialog] = useConfirm()
  const done: Record<Moderation, string> = {
    published: t`Approved`,
    hidden: t`Hidden`,
    spam: t`Marked as spam`,
  }
  const run = (post: DiscussionPost, to: Moderation) =>
    moderate.mutate(
      { postId: post.id, to },
      { onSuccess: () => void toast(done[to]), onError: (e) => void toast(errorText(e)) }
    )
  return {
    dialog,
    busy: moderate.isPending,
    act: (post: DiscussionPost, to: Moderation) => {
      if (to === post.state || (to === "spam" && post.author.kind === "member")) return
      if (to !== "spam") return run(post, to)
      confirm({
        title: <Trans>Mark this post as spam?</Trans>,
        description: (
          <Trans>
            It is hidden with every other post of its author still waiting for approval, and their later posts always
            wait for a member.
          </Trans>
        ),
        confirm: <Trans>Mark as spam</Trans>,
        run: () => run(post, "spam"),
      })
    },
  }
}
