import { useMutation, useQueryClient } from "@tanstack/react-query"

import { activate, type Locale } from "@/i18n"
import { api, unwrap } from "@/lib/api"
import { meKey, useMe } from "@/lib/session"

export function useChangeLocale() {
  const qc = useQueryClient()
  const me = useMe()
  const save = useMutation({
    mutationFn: (locale: Locale) => unwrap(api.PATCH("/v1/me", { body: { locale } })),
    onSuccess: (data) => qc.setQueryData(meKey, data),
    onError: () => {
      if (me.data) void activate(me.data.person.locale)
    },
  })
  return (locale: Locale) => {
    void activate(locale)
    if (me.data && me.data.person.locale !== locale) save.mutate(locale)
  }
}
