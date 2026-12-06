import { useReport } from "@/features/broadcasts/broadcastQueries"
import { useAddress } from "@/hooks/use-address"
import type { Broadcast } from "@/lib/api"

export function useLanguageReport(b: Broadcast) {
  const { params, set } = useAddress()
  const whole = useReport(b.id)
  const tags = (whole.data?.locales ?? []).map((l) => l.locale)
  const asked = params.get("lang") ?? ""
  const locale = tags.length > 1 && tags.includes(asked) ? asked : ""
  const narrowed = useReport(b.id, !!locale, locale)
  return {
    whole,
    report: locale ? narrowed : whole,
    tags: tags.length > 1 ? tags : [],
    locale,
    setLocale: (lang: string) => set({ lang }),
  }
}
