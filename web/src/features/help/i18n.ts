import type { Messages } from "@lingui/core"

import { needCatalog } from "@/i18n"

await needCatalog("help", import.meta.glob<{ messages: Messages }>("../../locales/*/help.po"))
