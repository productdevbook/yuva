import { useLingui } from "@lingui/react/macro"

export function useFilterNames() {
  const { t } = useLingui()
  return {
    plan: t`Plan`,
    country: t`Country`,
    open: t`Has an open conversation`,
    blocked: t`Blocked`,
    undeliverable: t`Undeliverable address`,
  }
}
