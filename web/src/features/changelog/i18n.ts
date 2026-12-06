import "@/features/help/i18n"
import "@/features/designs/i18n"
import type { Messages } from "@lingui/core"

import { needCatalog } from "@/i18n"

await needCatalog("changelog", import.meta.glob<{ messages: Messages }>("../../locales/*/changelog.po"))
