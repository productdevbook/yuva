import { useRoute } from "@hamur/adapter-react"
import { defaultLocale, type Locale } from "./routes"

export const useLocale = () => (useRoute().params.locale ?? defaultLocale) as Locale
