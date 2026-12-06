import { useLingui } from "@lingui/react/macro"

import type { HelpArticleSummary, HelpCollection, HelpIcon } from "@/lib/api"

export function useIconText(): Record<HelpIcon, string> {
  const { t } = useLingui()
  return {
    book: t`Book`,
    rocket: t`Rocket`,
    settings: t`Settings`,
    billing: t`Billing`,
    user: t`Person`,
    team: t`Team`,
    shield: t`Shield`,
    lock: t`Lock`,
    plug: t`Plug`,
    code: t`Code`,
    chat: t`Chat`,
    mail: t`Mail`,
    bell: t`Bell`,
    chart: t`Chart`,
    globe: t`Globe`,
    mobile: t`Phone`,
    star: t`Star`,
    help: t`Question mark`,
  }
}

export function collectionName(c: HelpCollection, ...prefer: string[]) {
  for (const l of prefer) if (c.translations[l]?.name) return c.translations[l].name
  return Object.values(c.translations)[0]?.name ?? ""
}

export function articleTitle(a: HelpArticleSummary, ...prefer: string[]) {
  for (const l of prefer) {
    const tr = a.translations.find((x) => x.locale === l)
    if (tr) return tr.title
  }
  return a.translations[0]?.title ?? ""
}
