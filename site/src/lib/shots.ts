import type { ImageMeta } from "hamur"
import analyticsEnDark from "#app/assets/shots/panel-analytics-en-dark.webp?meta"
import analyticsEnLight from "#app/assets/shots/panel-analytics-en-light.webp?meta"
import analyticsTrDark from "#app/assets/shots/panel-analytics-tr-dark.webp?meta"
import analyticsTrLight from "#app/assets/shots/panel-analytics-tr-light.webp?meta"
import broadcastEnDark from "#app/assets/shots/panel-broadcast-en-dark.webp?meta"
import broadcastEnLight from "#app/assets/shots/panel-broadcast-en-light.webp?meta"
import broadcastTrDark from "#app/assets/shots/panel-broadcast-tr-dark.webp?meta"
import broadcastTrLight from "#app/assets/shots/panel-broadcast-tr-light.webp?meta"
import migrationEnDark from "#app/assets/shots/panel-migration-en-dark.webp?meta"
import migrationEnLight from "#app/assets/shots/panel-migration-en-light.webp?meta"
import migrationTrDark from "#app/assets/shots/panel-migration-tr-dark.webp?meta"
import migrationTrLight from "#app/assets/shots/panel-migration-tr-light.webp?meta"
import feedbackEnDark from "#app/assets/shots/panel-feedback-en-dark.webp?meta"
import feedbackEnLight from "#app/assets/shots/panel-feedback-en-light.webp?meta"
import feedbackTrDark from "#app/assets/shots/panel-feedback-tr-dark.webp?meta"
import feedbackTrLight from "#app/assets/shots/panel-feedback-tr-light.webp?meta"
import phoneThreadEnDark from "#app/assets/shots/panel-phone-thread-en-dark.webp?meta"
import phoneThreadEnLight from "#app/assets/shots/panel-phone-thread-en-light.webp?meta"
import phoneThreadTrDark from "#app/assets/shots/panel-phone-thread-tr-dark.webp?meta"
import phoneThreadTrLight from "#app/assets/shots/panel-phone-thread-tr-light.webp?meta"
import iosListEnDark from "#app/assets/shots/ios-list-en-dark.webp?meta"
import iosListEnLight from "#app/assets/shots/ios-list-en-light.webp?meta"
import iosListTrDark from "#app/assets/shots/ios-list-tr-dark.webp?meta"
import iosListTrLight from "#app/assets/shots/ios-list-tr-light.webp?meta"
import iosThreadEnDark from "#app/assets/shots/ios-thread-en-dark.webp?meta"
import iosThreadEnLight from "#app/assets/shots/ios-thread-en-light.webp?meta"
import iosThreadTrDark from "#app/assets/shots/ios-thread-tr-dark.webp?meta"
import iosThreadTrLight from "#app/assets/shots/ios-thread-tr-light.webp?meta"
import androidListEnDark from "#app/assets/shots/android-list-en-dark.webp?meta"
import androidListEnLight from "#app/assets/shots/android-list-en-light.webp?meta"
import androidListTrDark from "#app/assets/shots/android-list-tr-dark.webp?meta"
import androidListTrLight from "#app/assets/shots/android-list-tr-light.webp?meta"
import androidThreadEnDark from "#app/assets/shots/android-thread-en-dark.webp?meta"
import androidThreadEnLight from "#app/assets/shots/android-thread-en-light.webp?meta"
import androidThreadTrDark from "#app/assets/shots/android-thread-tr-dark.webp?meta"
import androidThreadTrLight from "#app/assets/shots/android-thread-tr-light.webp?meta"
import phoneEnDark from "#app/assets/shots/panel-phone-list-en-dark.webp?meta"
import phoneEnLight from "#app/assets/shots/panel-phone-list-en-light.webp?meta"
import phoneTrDark from "#app/assets/shots/panel-phone-list-tr-dark.webp?meta"
import phoneTrLight from "#app/assets/shots/panel-phone-list-tr-light.webp?meta"
import threadEnDark from "#app/assets/shots/panel-thread-en-dark.webp?meta"
import threadEnLight from "#app/assets/shots/panel-thread-en-light.webp?meta"
import threadTrDark from "#app/assets/shots/panel-thread-tr-dark.webp?meta"
import threadTrLight from "#app/assets/shots/panel-thread-tr-light.webp?meta"
import widgetEnDark from "#app/assets/shots/widget-en-dark.webp?meta"
import widgetEnLight from "#app/assets/shots/widget-en-light.webp?meta"
import widgetTrDark from "#app/assets/shots/widget-tr-dark.webp?meta"
import widgetTrLight from "#app/assets/shots/widget-tr-light.webp?meta"
import type { Locale } from "./routes"

type Pair = { light: ImageMeta; dark: ImageMeta }
export type Shots = {
  analytics: Pair
  broadcast: Pair
  migration: Pair
  thread: Pair
  phoneThread: Pair
  feedback: Pair
  phone: Pair
  widget: Pair
  ios: { list: Pair; thread: Pair }
  android: { list: Pair; thread: Pair }
}

const en: Shots = {
  analytics: { light: analyticsEnLight, dark: analyticsEnDark },
  broadcast: { light: broadcastEnLight, dark: broadcastEnDark },
  migration: { light: migrationEnLight, dark: migrationEnDark },
  thread: { light: threadEnLight, dark: threadEnDark },
  phoneThread: { light: phoneThreadEnLight, dark: phoneThreadEnDark },
  feedback: { light: feedbackEnLight, dark: feedbackEnDark },
  phone: { light: phoneEnLight, dark: phoneEnDark },
  widget: { light: widgetEnLight, dark: widgetEnDark },
  ios: {
    list: { light: iosListEnLight, dark: iosListEnDark },
    thread: { light: iosThreadEnLight, dark: iosThreadEnDark },
  },
  android: {
    list: { light: androidListEnLight, dark: androidListEnDark },
    thread: { light: androidThreadEnLight, dark: androidThreadEnDark },
  },
}

const byLocale: Partial<Record<Locale, Shots>> = {
  tr: {
    analytics: { light: analyticsTrLight, dark: analyticsTrDark },
    broadcast: { light: broadcastTrLight, dark: broadcastTrDark },
    migration: { light: migrationTrLight, dark: migrationTrDark },
    thread: { light: threadTrLight, dark: threadTrDark },
    phoneThread: { light: phoneThreadTrLight, dark: phoneThreadTrDark },
    feedback: { light: feedbackTrLight, dark: feedbackTrDark },
    phone: { light: phoneTrLight, dark: phoneTrDark },
    widget: { light: widgetTrLight, dark: widgetTrDark },
    ios: {
      list: { light: iosListTrLight, dark: iosListTrDark },
      thread: { light: iosThreadTrLight, dark: iosThreadTrDark },
    },
    android: {
      list: { light: androidListTrLight, dark: androidListTrDark },
      thread: { light: androidThreadTrLight, dark: androidThreadTrDark },
    },
  },
}

export function shots(locale: Locale): Shots {
  return byLocale[locale] ?? en
}
