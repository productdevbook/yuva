import { useEffect, useState } from "react"

import type { AddressOption } from "@/components/common/AddressChips"
import { useContactSearch } from "@/features/contact/queries"

export function useSuggestions() {
  const [text, setText] = useState("")
  const [query, setQuery] = useState("")
  useEffect(() => {
    const id = setTimeout(() => setQuery(text), 200)
    return () => clearTimeout(id)
  }, [text])
  const results = useContactSearch(query, query.length >= 2)
  const options: AddressOption[] =
    query.length < 2
      ? []
      : (results.data ?? []).flatMap((c) => c.emails.map((email) => ({ email: email.toLowerCase(), name: c.name })))
  return { options, onType: setText }
}
