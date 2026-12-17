import { ordered, slugOf } from "#app/lib/docs"

export const entries = () => ordered().map((doc) => ({ slug: slugOf(doc) }))
export const dynamicParams = false
