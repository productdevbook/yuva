import { Trans } from "@lingui/react/macro"

import { host } from "@/features/public/kinds"
import { StateDot } from "@/features/public/PublishState"
import { useLanguageName } from "@/lib/format"

export function PageMeta({
  published,
  url,
  locales,
  main,
  more,
}: {
  published: boolean
  url: string
  locales?: string[]
  main?: string
  more?: React.ReactNode
}) {
  const language = useLanguageName()
  const others = (locales ?? [])
    .filter((l) => l !== main)
    .map(language)
    .join(", ")
  const sep = <span aria-hidden>·</span>
  return (
    <>
      <span className="inline-flex items-center gap-1.5 text-foreground">
        <StateDot tone={published ? "good" : "warn"} />
        {published ? <Trans>Published</Trans> : <Trans>Not published</Trans>}
      </span>
      {published ? (
        <a href={url} target="_blank" rel="noreferrer" dir="ltr" className="hover:text-foreground hover:underline">
          {host(url)}
        </a>
      ) : (
        <span dir="ltr">{host(url)}</span>
      )}
      {main && (
        <>
          {sep}
          <span>
            {others ? (
              <Trans>
                {language(main)} (main) and {others}
              </Trans>
            ) : (
              language(main)
            )}
          </span>
        </>
      )}
      {more && (
        <>
          {sep}
          <span>{more}</span>
        </>
      )}
    </>
  )
}
