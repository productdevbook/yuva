import type { Messages } from "@lingui/core"

import { needCatalog } from "@/i18n"

await needCatalog("analytics", import.meta.glob<{ messages: Messages }>("../../locales/*/analytics.po"))
