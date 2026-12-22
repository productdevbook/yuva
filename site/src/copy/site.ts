import type { I18n } from "@lingui/core"
import { msg } from "@lingui/core/macro"

export function siteCopy(i18n: I18n) {
  return {
    features: i18n._(msg`Features`),
    assistants: i18n._(msg`Assistants`),
    pricing: i18n._(msg`Pricing`),
    blog: i18n._(msg`Blog`),
    signIn: i18n._(msg`Sign in`),
    signUp: i18n._(msg`Create an account`),
    menu: i18n._(msg`Menu`),
    nav: i18n._(msg`Site`),
    home: i18n._(msg`Yuva home`),
    copy: i18n._(msg`Copy`),
    copied: i18n._(msg`Copied`),
    startFree: i18n._(msg`Create a free account`),
    readSetup: i18n._(msg`Read the setup`),
    blurb: i18n._(
      msg`E-mail, live chat and in-app support; newsletters, analytics, status pages and MCP. Open source, on one server.`
    ),
    product: i18n._(msg`Product`),
    developers: i18n._(msg`Developers`),
    emailLink: i18n._(msg`E-mail and team mail`),
    chatLink: i18n._(msg`Live chat and mobile SDK`),
    aiLink: i18n._(msg`AI assistants`),
    newsLink: i18n._(msg`Newsletters and templates`),
    analyticsLink: i18n._(msg`Analytics`),
    migrationLink: i18n._(msg`Migration`),
    pagesLink: i18n._(msg`Help center and status`),
    docs: i18n._(msg`Docs`),
    api: i18n._(msg`API and OpenAPI`),
    mobile: i18n._(msg`iOS and Android SDK`),
    shadcn: i18n._(msg`shadcn components`),
    install: i18n._(msg`Install on your own server`),
    releases: i18n._(msg`Releases`),
    contact: i18n._(msg`Write to us`),
    brand: i18n._(msg`Brand`),
    license: i18n._(msg`License`),
    company: "Kuzey Yazılım",
    answered: i18n._(msg`ANSWERED`),
  }
}

export type SiteCopy = ReturnType<typeof siteCopy>
