# Mobile-SDKs

Native SDKs für iOS (SwiftUI) und Android (Jetpack Compose) geben Ihrer App eine Unterhaltungsliste,
einen Verlauf mit Anhängen, ein Feedback-Formular, Ihr Hilfecenter, Neuigkeiten und Roadmap sowie einen
Ungelesen-Zähler.

Hier geht es um die SDKs für Ihre eigene App. Die Apps, in denen Ihr Team antwortet, stehen unter [Mitglieds-Apps](member-apps.md).

## 1. Einen App-Kanal anlegen

Im Panel: Settings → den Posteingang → Channels → App. Kopieren Sie den öffentlichen Schlüssel des
Kanals (`yuva_pk_…`); er wird mit Ihrer App ausgeliefert und ist kein Geheimnis. Für angemeldete
Nutzer liefert Ihr Backend ein [Identitäts-Token](identity.md).

## 2. iOS

Voraussetzung ist iOS 17 oder macOS 14. In Xcode: File → Add Package Dependencies… →
`https://github.com/productdevbook/yuva.git`, Produkt `YuvaKit`.

```swift
import YuvaKit

let yuva = YuvaClient(configuration: YuvaConfiguration(
    serverURL: URL(string: "https://support.example.com")!,
    channelKey: "yuva_pk_xxxxxxxxxxxxxxxx",
    identityToken: { try await MyAPI.yuvaIdentityToken() }
))

YuvaConversationsView(client: yuva, openConversationId: $openConversationId)
```

## 3. Android

Voraussetzung ist minSdk 26. Fügen Sie `maven("https://jitpack.io")` zu Ihren Repositories hinzu
und nehmen Sie den Release-Tag als Version (JitPack braucht für einen neuen Tag ein paar Minuten zum
Bauen):

```kotlin
implementation("com.github.productdevbook:yuva:v0.9.0")
```

```kotlin
val yuva = YuvaClient(context, YuvaConfiguration(
    serverUrl = "https://support.example.com",
    channelKey = "yuva_pk_xxxxxxxxxxxxxxxx",
    identityToken = { myApi.yuvaIdentityToken() },
))

YuvaConversationsView(client = yuva, openConversationId = conversationId, onClose = { finish() })
```

Imports: `dev.yuva` für den Client, `dev.yuva.ui` für die Views.

Rufen Sie auf beiden Plattformen nach der Anmeldung des Nutzers `identify()` auf und nach der
Abmeldung `signOut()`.

## 4. Push-Benachrichtigungen

Ihr Backend versendet die Pushes; Yuva sagt ihm, wann.

1. Legen Sie einen [Webhook](webhooks.md) für `message.created` an.
2. Wenn `data.message.direction` `out` ist, `data.message.kind` `message` und
   `data.contact.online` `false`, senden Sie einen Push an den Nutzer in `data.contact.external_ids`.
3. Legen Sie `data.message.conversation_id` als `yuva_conversation_id` in den Push (APNs: neben
   `aps`; FCM: in `data`).

Tippt der Nutzer darauf, gibt `Yuva.handleNotification(...)` die Unterhaltungs-ID zurück; übergeben
Sie sie als `openConversationId` an `YuvaConversationsView`.

```swift
let id = Yuva.handleNotification(response.notification.request.content.userInfo)
```

### Von Yuva gesendeter Push

Statt des Webhooks kann Yuva den Antwort-Push selbst senden, wenn der `app`-Kanal APNs- und
FCM-Zugangsdaten hat und die Push-Einstellung aktiv ist. Die App übergibt dem SDK nur ihr
Geräte-Token; das SDK hat keine Firebase-Abhängigkeit.

```swift
func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
    Yuva.setPushToken(deviceToken)
}
```

```kotlin
class AppMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) = Yuva.setPushToken(token)
}
```

Das SDK registriert das Token beim Start, bei einer Token-Änderung und nach `identify()` für die
aktuelle Sitzung und versucht es bei Netzwerkfehlern still erneut. `signOut()` entfernt das Gerät;
danach kommt kein Push an, bis die App `setPushToken` erneut aufruft. Dieselben Aufrufe gibt es am
Client (`yuva.setPushToken(...)`). Eine App, die `setPushToken` nie aufruft, sendet ihre Pushes
weiter selbst. Der Push trägt `yuva_conversation_id` wie ein selbst gesendeter;
`Yuva.handleNotification(...)` öffnet die Unterhaltung.

### Ungelesen-Zähler

`client.unread` zählt, was der Nutzer noch nicht gelesen hat: `messages` ist die Zahl der Unterhaltungen mit
einer ungelesenen Antwort, `whatsNew` die Zahl neuer [Neuigkeiten](whats-new.md)-Einträge.

```swift
Text("\(yuva.unread.messages)")          // beobachtbar, aktualisiert sich selbst
await yuva.unread.refresh()              // wenn Ihr Push ankommt
```

```kotlin
val messages by yuva.unread.messages.collectAsState()   // StateFlow<Int>
yuva.unread.refresh()                                   // in einer Coroutine, wenn Ihr Push ankommt
```

Solange die App im Vordergrund ist und der Nutzer eine Sitzung hat, ändert sich der Zähler live. Das Lesen
eines Zählers legt nie einen Besucher an, und `signOut()` setzt beide auf 0. Die Markierung für Neuigkeiten
bleibt auf dem Gerät; bevor der Nutzer etwas geöffnet hat, zählen die Einträge der letzten 30 Tage, und
höchstens 10 werden gezählt.

## 5. Newsletter-Abonnements

Angemeldete Nutzer können in Ihrer App Abonnements von [Mailinglisten](lists.md) verwalten. Die
Sitzung muss identifiziert sein (Identitäts-Token); anonyme Sitzungen erhalten `identity_required`.
Weitere Fehler: `no_email` (der Nutzer hat keine E-Mail-Adresse) und `not_found` (unbekannte Liste).

`subscribe` gibt `subscribed` zurück, oder `pending`, wenn eine Bestätigungs-E-Mail gesendet wurde
(Double-Opt-in). `consentText` ist der Text, dem die Person zugestimmt hat, etwa die Beschriftung
neben Ihrem Schalter; er wird mit dem Einwilligungseintrag gespeichert.

```swift
let lists = try await yuva.subscriptions()
let state = try await yuva.subscribe(listId: list.id, consentText: "Produktneuigkeiten senden")
try await yuva.unsubscribe(listId: list.id)
```

```kotlin
val lists = yuva.subscriptions()
val state = yuva.subscribe(list.id, "Produktneuigkeiten senden")
yuva.unsubscribe(list.id)
```

## 6. App-Updates

Ist im Store eine neuere Version Ihrer App verfügbar, sehen Personen mit einer älteren Version eine
kurze Meldung mit "Aktualisieren" und "Später". "Später" blendet sie bis zur nächsten Version aus.
Wer unter der von Ihnen gesetzten Mindestversion liegt, sieht eine Vollbild-Meldung nur mit
"Aktualisieren" und kann die App erst nach dem Update nutzen. Die Meldung ist standardmäßig an, aber
Yuva muss die neueste Version kennen:

- **iOS**: Tragen Sie in den Einstellungen des App-Kanals unter App-Updates den App-Store-Link Ihrer App
  ein (`https://apps.apple.com/…/id123456789`). Ohne Link sucht Yuva die Bundle-ID aus den
  Push-Einstellungen im US-App-Store. Yuva liest die Version alle paar Stunden aus dem App Store.
- **Android**: Google Play hat keine öffentliche Versionsabfrage. Tragen Sie die Version bei Google Play
  nach jeder Veröffentlichung selbst in dieselben Einstellungen ein.

Dieselben Einstellungen enthalten den Schalter für die Meldung, Ihren eigenen Meldungstext je Sprache
(leer heißt: der Text des SDK in der Sprache der Person) und die beiden Mindestversionen. Eine
Mindestversion sperrt alle darunter aus; Yuva lehnt deshalb eine ab, die über der neuesten bekannten
Version liegt. Mindestversionen stehen im Audit-Log.

Eine Zeile an der Wurzel Ihrer App zeigt die Meldung beim Start, noch bevor sich jemand angemeldet hat.
Auch die Views von Yuva (`YuvaConversationsView`) zeigen sie, nie doppelt.

```swift
ContentView().yuvaUpdatePrompt(yuva)
```

```kotlin
setContent {
    AppTheme {
        App()
        YuvaUpdatePrompt(yuva)
    }
}
```

Ohne die Bildschirme von Yuva lesen Sie `yuva.updates.state` (`none`, `available` oder `required`, jeweils
mit der neuesten Version und Ihrer Meldung) und rufen `check()`, `openStore()` und `dismiss()` auf
`yuva.updates` auf. Unter Android ist `state` ein `StateFlow`.

Der Button "Aktualisieren" öffnet den App Store (iOS) oder die Play-Store-Seite Ihrer App (Android).
Wollen Sie das selbst übernehmen, übergeben Sie `onUpdate`, zum Beispiel um das In-App-Update von
Google Play zu starten. Das SDK enthält Googles Bibliothek nicht, weil ihre Lizenz keine Open-Source-Lizenz
ist; fügen Sie `com.google.android.play:app-update` Ihrer App hinzu und rufen Sie sie aus `onUpdate` auf:

```kotlin
YuvaUpdatePrompt(yuva, onUpdate = { startPlayInAppUpdate() })
```

Gut zu wissen:

- Das SDK prüft beim Start und wenn die App in den Vordergrund zurückkehrt, höchstens einmal pro
  Stunde. Es braucht keine Sitzung und keinen angemeldeten Nutzer.
- Nur App-Versionen, die mit einem SDK mit dieser Funktion gebaut sind, zeigen die Meldung. Ältere
  Versionen im Umlauf bleiben, wie sie sind.
- Ist Yuva nicht erreichbar oder antwortet mit einem Fehler, wird nichts angezeigt und niemand
  gesperrt. Ein erforderliches Update wird nicht über Starts hinweg gemerkt.
- Unter iOS erscheint die Meldung nicht, wenn die neueste Version ein neueres iOS braucht, als das
  Gerät hat.

## Referenz

### Views

| View | Zeigt |
|---|---|
| `YuvaConversationsView` | Die Unterhaltungen des Nutzers; öffnet und beginnt Verläufe. |
| `YuvaThreadView` (iOS) | Einen Verlauf. |
| `YuvaHelpView` | Das [Hilfecenter](help-center.md) des Posteingangs: Suche, Sammlungen und Artikel. Öffnet mit `article` (der ID) einen Artikel oder mit `query` eine Suche. Braucht keinen angemeldeten Nutzer. Unter Android fügt `onClose` eine Schaltfläche zum Schließen hinzu. |
| `YuvaWhatsNewView` | Die [Neuigkeiten](whats-new.md) des Posteingangs, neueste zuerst; öffnet mit `entry` (der ID) einen Eintrag. Braucht keinen angemeldeten Nutzer. |
| `YuvaRoadmapView` | Das [Roadmap-Board](roadmap-board.md) des Posteingangs: Ideen nach Phase und Stimmen, Antworten und Vorschlagen; öffnet mit `idea` eine Idee. Abstimmen und Vorschlagen braucht einen identifizierten Nutzer; anderen wird gesagt, sie sollen sich anmelden, und mit `onSignInRequired` kann Ihre App ihre Anmeldung starten. |
| `YuvaFeedbackView` | Feedback mit Kategorie, optionalen Screenshots oder Dateien und Gerätedaten. Nimmt `screen` und `onDone`. |

Geschlossene Unterhaltungen zeigen eine Bewertungskarte, wenn der Posteingang um Bewertungen bittet.

Die Schaltfläche + im Verlauf und die zum Anhängen im Feedback-Formular bieten Fotos und Dateien an; die
Dateiauswahl zeigt nur die Typen, die der App-Kanal erlaubt, und sind nur Bilder erlaubt, öffnet die Schaltfläche
direkt die Fotos. Zu einer Nachricht gehören bis zu 10 Dateien. Eine zu große Datei oder eine mit anderem Typ wird
abgelehnt, bevor sie geladen wird. Dateien Ihres Teams öffnen sich in Quick Look (iOS, mit Teilen) oder in der
Anzeige-App des Telefons (Android). Geöffnete Dateien und Bilder liegen im temporären Speicher der App, außerhalb
von Geräte-Backups; `signOut()` und ein `identify()`, das eine Sitzung für einen anderen Nutzer beginnt,
löschen sie.

Eine Nachricht, die der Nutzer ohne Verbindung sendet, bleibt auf dem Gerät und wird gesendet, sobald die
App wieder geöffnet und online ist, auch wenn der Verlauf verlassen oder die App neu gestartet wurde. Im Verlauf und
in der Liste steht „Wartet auf Versand“; lehnt der Server sie ab, steht dort „Nicht gesendet“, im Verlauf mit dem
Grund, „Erneut versuchen“ und „Löschen“. Solange die App nicht läuft, wird nichts gesendet. Nicht gesendete
Nachrichten und der Text im Eingabefeld liegen im privaten Speicher der App, außerhalb von Geräte-Backups;
`signOut()` und das `identify()` eines anderen Nutzers löschen sie.

Ist niemand erreichbar, bittet der Verlauf anonyme Nutzer nach ihrer ersten Nachricht um eine E-Mail-Adresse.
Yuva schickt einen Bestätigungslink dorthin; ist die Adresse bestätigt, erreichen ungelesene Antworten den Nutzer
auch per E-Mail. Die Karte zeigt danach, ob der Link gesendet, nicht zustellbar oder bestätigt ist, und lässt den
Nutzer die Adresse ändern oder den Link erneut senden. Nutzer mit Identitätstoken werden nie gefragt: Geben Sie
deren `email` im [Token](identity.md) mit.

Das Fragen ist für jeden App-Kanal eingeschaltet. Zum Ausschalten schalten Sie Nach E-Mail fragen in den
Einstellungen des App-Kanals aus oder setzen `ask_email_offline` am Kanal auf false, über die API oder das [MCP-Werkzeug](mcp.md) `update_app_channel`:

```sh
curl -X PATCH https://support.example.com/v1/channels/$CHANNEL_ID \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"app": {"ask_email_offline": false}}'
```

Der Schlüssel braucht den Scope `inboxes:manage`. Solange es aus ist, schlägt `setContactEmail` mit `403` fehl.

Solange kein `section` gesetzt ist, zeigt `YuvaConversationsView` über den Unterhaltungen die Zeilen
Hilfecenter, Neuigkeiten (mit Ungelesen-Zahl) und Roadmap, jeweils wenn der Posteingang ein veröffentlichtes
[Hilfecenter](help-center.md), [Neuigkeiten](whats-new.md) oder ein öffentliches
[Roadmap-Board](roadmap-board.md) hat. Nutzer suchen und lesen Artikel
in der Sprache ihres Geräts, oder in der des Centers, wenn es diese nicht anbietet, und geben an, ob ein Artikel
hilfreich war. Die Schaltfläche zum Schreiben unter einem Artikel beginnt eine Unterhaltung, die Ihrem Team zeigt,
welcher Artikel gelesen wurde. Artikel, die Ihr Team als Karte sendet, öffnen sich in der App. Links in einem Artikel
öffnen sich im Browser, Skripte darin laufen nie.

Eine Nachricht, die ein Mitglied entfernt hat, erscheint als „Diese Nachricht wurde entfernt“ in der Unterhaltung und
in der Listenvorschau. Ihr `redacted` ist true, der Text leer, und `events()` sendet `YuvaEvent.messageRedacted(message)`
(Kotlin `YuvaEvent.MessageRedacted(message)`).

### KI-Agent

Beantwortet im App-Kanal der [KI-Agent](ai-agent.md) selbst, kennzeichnet `YuvaThreadView` seine Nachrichten mit „KI“,
sagt „Zuerst antwortet ein KI-Agent.“, fragt nach Zustimmung, wenn das Postfach sie verlangt, und bietet „Mit einer
Person sprechen“ an. Für eigene Ansichten: `YuvaInbox.ai` (Name, ob er gerade antwortet, `askConsent`, Datenschutzlink),
`YuvaConversation.aiHandling`, die Optionen `askPerson` und `aiConsent` der Sendeaufrufe und `askPerson(...)`.

Swift: `YuvaEvent.conversationUpdated` hat einen neuen letzten Wert, `aiHandling: Bool?`. Ein `switch`, das jeden Wert
dieses Falls benennt, braucht ihn.

### Schütteln, um Feedback zu senden

Optional. Ein Aufruf schaltet es ein; beim Schütteln des Geräts nimmt das SDK einen Screenshot des
aktuellen Bildschirms auf, fragt „Feedback senden?“ und öffnet das Feedback-Formular mit dem
Screenshot und einem `screen`-Wert.

```swift
Yuva.enableShakeToFeedback(client: client, screen: { currentRouteName }, isEnabled: { settings.shakeFeedback })
Yuva.disableShakeToFeedback()
```

```kotlin
Yuva.enableShakeToFeedback(application, client, screen = { currentRoute }, isEnabled = { prefs.shake })
Yuva.disableShakeToFeedback()
```

- `screen` liefert den Wert, der mit dem Feedback gespeichert wird, zum Beispiel Ihren aktuellen
  Routennamen. Ohne ihn nimmt das SDK den Klassennamen des obersten View Controllers (iOS) oder den
  Namen der Activity (Android).
- `isEnabled` wird bei jedem Schütteln abgefragt; geben Sie `false` zurück, um es zu ignorieren,
  zum Beispiel aus einer Einstellung.
- Nichts passiert, solange ein Textfeld den Fokus hat (iOS nutzt Schütteln dort für Widerrufen; unter
  Android solange die Tastatur offen ist), solange `YuvaFeedbackView` oder `YuvaConversationsView`
  angezeigt wird oder wenn `isEnabled` `false` liefert.
- iOS greift `motionShake` an den Fenstern der App ab. Android lauscht auf den Beschleunigungssensor,
  solange eine Activity Ihrer App im Vordergrund ist, und zeigt Bestätigung und Formular in einer
  SDK-Activity; übergeben Sie `theme` (ein Composable, das den Inhalt umschließt, zum Beispiel Ihr
  App-Theme), um dort Ihr eigenes Material-Theme zu verwenden.
- Rufen Sie es nach `signOut()` oder beim Austauschen des Clients erneut mit dem neuen Client auf.

### Datenschutz im App Store

`YuvaKit` bringt ein Privacy Manifest (`PrivacyInfo.xcprivacy`) mit, das Xcode in den
Datenschutzbericht Ihrer App übernimmt. Es erklärt kein Tracking und den `UserDefaults`-Zugriff, den das
SDK braucht, mit dem Grund `CA92.1`. Antworten Sie in App Store Connect für Tracking mit **No** und mit
**Data Linked to You**, Zweck **App Functionality**, für:

| Datentyp | Was es ist |
|---|---|
| Email Address | Die Adresse im Identitäts-Token oder die, die der Nutzer hinterlässt |
| Customer Support, Other User Content | Nachrichten, Feedback und angehängte Dateien |
| Photos or Videos | Angehängte Bilder und Screenshots |
| User ID | Die ID Ihres Nutzers aus dem Identitäts-Token |
| Device ID | Die zufälligen Installations- und Besucher-IDs und das Push-Token |
| Other Diagnostic Data | App-Version, Betriebssystem und Gerätemodell |

Enthält Ihr Identitäts-Token `name`, ergänzen Sie **Name** im Manifest und in den Antworten Ihrer App.
`YuvaAnalytics` hat [ein eigenes Manifest](analytics-apps.md#app-store).

### Client

| Member | Bedeutung |
|---|---|
| `serverURL` (Android `serverUrl`), `channelKey` | Ihr Server und der Schlüssel des App-Kanals. |
| `identityToken` | Gibt ein Token zurück, oder `nil` / `null` für anonym. |
| `maxAttachmentSize` | Größter Upload, Standard 25 MiB. Ein App-Kanal kann niedrigere [Datei-Grenzen](configuration.md#dateien-und-speicher) setzen; die SDKs lesen sie (`YuvaInbox.attachments`) und lehnen eine zu große Datei vor dem Upload mit demselben `413`- oder `415`-Fehler ab wie der Server. |
| `sendsClientInfo` | Standard `true`: App-Version und Build, Betriebssystem, Gerät, Sprachen und Zeitzone gehen mit der Sitzung und jeder Nachricht als [App- und Geräteangaben](headless.md) mit; Ihr Team sieht sie an Konversation und Kontakt. `false` sendet nichts. |
| `start()`, `identify()`, `signOut()` | Sitzung. |
| `conversations()`, `messages(...)` | Lesen, seitenweise. |
| `startConversation(...)`, `sendMessage(...)` | Schreiben, mit optionalen Anhängen. `startConversation` nimmt auch `helpArticleId`, den Artikel, von dem der Nutzer kommt. |
| `outbox` | Nachrichten, die offline nicht verloren gehen, für eigene Ansichten; `startConversation` und `sendMessage` werfen stattdessen einen Fehler. `send(conversationId:body:attachments:)` speichert und sendet, `pending(conversationId:)` listet noch nicht Gesendetes mit `state` (`sending`, `queued`, `failed`) und `error`, `retry(clientId:)` und `discard(clientId:)` gelten für eine Nachricht, `draft(conversationId:)` und `setDraft(conversationId:text:)` bewahren nicht gesendeten Text 30 Tage auf. Ohne `conversationId` ist die Unterhaltung gemeint, die mit der ersten Nachricht beginnt. `YuvaEvent.outboxChanged(conversationId)` (Kotlin `YuvaEvent.OutboxChanged`) meldet, wann Sie neu lesen sollten. Über 50 Nachrichten oder 100 MiB wirft `send` `outbox_full`. |
| `upload(contentsOf: url)` (Android `upload(uri)`) | Erstellt einen Anhang (`YuvaUpload`) aus einer vom Nutzer gewählten Datei. Prüft zuerst Typ und Größe und wirft, ohne sie zu laden, den Serverfehler `413 attachment_too_large` oder `415 attachment_type_not_allowed`. |
| `sendFeedback(YuvaFeedback(...))` | Feedback. |
| `rate(conversationId, rating, comment)` | Wenn `canRate` true ist. |
| `setContactEmail(email)` | Hinterlässt eine Adresse für Antworten und verschickt den Bestätigungslink, für eigene Ansichten: Fragen Sie, wenn `YuvaInbox.askEmailOffline` true ist. `YuvaContact.emailConfirmation` (`email`, `state`, `expiresAt`) sagt, wie es um den Link steht, und `YuvaEvent.contactUpdated(contact)` (Kotlin `YuvaEvent.ContactUpdated`) meldet Änderungen. Fehler: `400` bei ungültiger Adresse, `403`, wenn der Kanal nicht fragt, `429` bei zu vielen Versuchen. |
| `publicInbox()` | Die Einstellungen des Posteingangs ohne Sitzung; `help` ist gesetzt, wenn er ein veröffentlichtes Hilfecenter hat. |
| `help()`, `searchHelp(query:)`, `helpCollection(id:)`, `helpArticle(id:)` | Lesen das Hilfecenter ohne Sitzung, für eigene Ansichten. Ohne `locale` gilt die Sprache des Geräts. Übergeben Sie `searchHelp` `final: true`, sobald der Nutzer fertig getippt hat, damit die Suche im Bericht zählt. Ohne veröffentlichtes Center werfen sie `help_off`. |
| `rateHelpArticle(id:rating:)`, `helpSearchClicked(query:articleId:)` | Senden Ja oder Nein, bei einer Änderung mit der früheren Antwort als `previous`, und den Treffer, den ein Nutzer geöffnet hat. Übergeben Sie das `locale` des Artikels. |
| `YuvaMessage.cards` | Die mit einer Nachricht gesendeten Artikel: `title`, `excerpt`, `url` und `articleId`. |
| `events()` | Live-Updates (`AsyncStream` / `SharedFlow`). |
| `unread` | Die [Ungelesen-Zähler](#ungelesen-zähler). |
| `whatsNew(locale:, cursor:)`, `whatsNewEntry(id:)`, `markWhatsNewSeen(publishedAt)` | Neuigkeiten für eigene Ansichten ohne Sitzung lesen und als gelesen markieren. |
| `roadmap()`, `ideas(stage:, query:, sort:, cursor:)`, `idea(id:)` | Das öffentliche Roadmap-Board lesen. |
| `suggestIdea(title:, body:)`, `replyToIdea(id:, body:)`, `voteIdea(idea, voted:)` | Darauf schreiben. Braucht einen identifizierten Nutzer (`canJoinRoadmap`), sonst `403 sign_in_required`. |
| `subscriptions()`, `subscribe(listId, consentText)`, `unsubscribe(listId)` | Newsletter-Abonnements des angemeldeten Nutzers. |

Feedback aus Ihrem eigenen Backend, ohne SDK: `POST /v1/feedback` mit einem API-Schlüssel, der
`feedback:write` hat.
