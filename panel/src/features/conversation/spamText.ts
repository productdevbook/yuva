import { t } from "@lingui/core/macro"

export function spamDone(spam: boolean, spread: number) {
  const done = spam ? t`Marked as spam` : t`Not spam`
  return spread > 0 ? t`${done}, plus ${spread} more from the same sender` : done
}

export function spamBulkDone(spam: boolean, n: number, spread: number) {
  const done = spam ? t`${n} marked as spam` : t`${n} marked as not spam`
  return spread > 0 ? t`${done}, plus ${spread} more from the same sender` : done
}
