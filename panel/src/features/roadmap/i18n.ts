import type { Messages } from "@lingui/core"

import { needCatalog } from "@/i18n"

await needCatalog("roadmap", import.meta.glob<{ messages: Messages }>("../../locales/*/roadmap.po"))
