import type { Messages } from "@lingui/core"

import { needCatalog } from "@/i18n"

await needCatalog("designs", import.meta.glob<{ messages: Messages }>("../../locales/*/designs.po"))
