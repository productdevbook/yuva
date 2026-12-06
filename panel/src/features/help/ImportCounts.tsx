import { Plural } from "@lingui/react/macro"

import type { HelpImport } from "@/lib/api"

export function ImportCounts({ item }: { item: HelpImport }) {
  const c = item.counts
  const saved = c.translations_created + c.translations_updated
  return (
    <ul className="grid gap-x-6 gap-y-1 text-sm tabular-nums sm:grid-cols-2">
      <li>
        <Plural value={c.collections} one="# collection" other="# collections" />
      </li>
      <li>
        <Plural value={c.articles} one="# article read" other="# articles read" />
      </li>
      <li>
        <Plural value={saved} one="# draft saved" other="# drafts saved" />
      </li>
      {c.translations_unchanged > 0 && (
        <li>
          <Plural value={c.translations_unchanged} one="# translation unchanged" other="# translations unchanged" />
        </li>
      )}
      {c.translations_kept > 0 && (
        <li>
          <Plural value={c.translations_kept} one="# edited draft kept" other="# edited drafts kept" />
        </li>
      )}
      <li>
        <Plural value={c.images_stored} one="# image stored" other="# images stored" />
      </li>
      {c.images_failed > 0 && (
        <li>
          <Plural value={c.images_failed} one="# image failed" other="# images failed" />
        </li>
      )}
      {c.links_rewritten > 0 && (
        <li>
          <Plural value={c.links_rewritten} one="# link rewritten" other="# links rewritten" />
        </li>
      )}
      {c.truncated > 0 && (
        <li>
          <Plural
            value={c.truncated}
            one="# body cut at 100,000 characters"
            other="# bodies cut at 100,000 characters"
          />
        </li>
      )}
      {c.failed > 0 && (
        <li>
          <Plural value={c.failed} one="# item could not be written" other="# items could not be written" />
        </li>
      )}
    </ul>
  )
}
