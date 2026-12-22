import type { Messages } from "@lingui/core"

import { needCatalog } from "@/i18n"

await needCatalog("reports", import.meta.glob<{ messages: Messages }>("../../locales/*/reports.po"))
