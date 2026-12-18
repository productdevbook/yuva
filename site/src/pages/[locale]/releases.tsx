import { useData } from "@hamur/adapter-react"
import type { Release } from "#app/lib/changelog"
import { useLocale } from "#app/lib/locale"
import ReleasesView from "#app/views/ReleasesView"

export default function Page() {
  const { all } = useData<{ all: Release[] }>()
  return <ReleasesView locale={useLocale()} all={all} />
}
