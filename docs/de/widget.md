# Web-Widget

`<yuva-chat>` bringt einen Live-Chat auf Ihre Website oder einen Unterhaltungsverlauf in Ihr eigenes
Produkt. Es funktioniert auf jeder Seite und mit jedem Framework.

## 1. Einen Chat-Kanal anlegen

Im Panel: Settings → den Posteingang → Channels → Chat. Tragen Sie jede Origin ein, die das Widget
zeigen darf, etwa `https://www.example.com`, und kopieren Sie dann den öffentlichen Schlüssel des
Kanals (`yuva_pk_…`). Der Schlüssel ist kein Geheimnis.

## 2. Einbinden

```html
<script src="https://support.example.com/yuva.js" defer></script>
<yuva-chat channel="yuva_pk_xxxxxxxxxxxxxxxx"></yuva-chat>
```

Das zeigt einen schwebenden Launcher. Mit einem Bundler: `npm install useyuva`,
`import "useyuva/chat"` und das Attribut `server` setzen. In Nuxt: `modules: ["useyuva/nuxt"]`,
`yuva: { server, channel }` in der `nuxt.config` und `<YuvaChat />`. Sendet Ihre Website eine
Content Security Policy, erlauben Sie Ihren Yuva-Server in `script-src` und `connect-src`
(`https://` und `wss://`).

## 3. Angemeldete Nutzer

Ihr Backend signiert ein [Identitäts-Token](identity.md) für den aktuellen Nutzer; das Widget fragt
es ab:

```js
document.querySelector("yuva-chat").setIdentityToken(async () => {
  const response = await fetch("/api/yuva-identity-token");
  return response.ok ? (await response.json()).token : null;
});
```

Geben Sie für anonyme Besucher `null` zurück. Rufen Sie die Methode nach der Anmeldung erneut auf und
nach der Abmeldung `signOut()`.

In React und Nuxt übergeben Sie die Funktion als `identityToken`. Eine neue Funktion in einem späteren Rendering
startet den Chat nicht neu; der Wechsel zu `null` meldet den Besucher ab. Kann sich ohne diesen Schritt ein anderer
Nutzer anmelden, geben Sie `<YuvaChat>` die ID des Nutzers als `key`.

## 4. Ihre eigene Schaltfläche

`launcher="hidden"` entfernt den schwebenden Launcher. Öffnen Sie den Chat von einer beliebigen Stelle Ihrer Seite:

```html
<yuva-chat channel="yuva_pk_xxxxxxxxxxxxxxxx" launcher="hidden"></yuva-chat>
<button id="ask">Frage zu dieser Bestellung</button>
<script>
  const chat = document.querySelector("yuva-chat");
  document.getElementById("ask").addEventListener("click", () => chat.compose({ text: "I have a question about order 42." }));
  chat.addEventListener("yuva-conversation-started", (event) => console.log(event.detail.conversationId));
</script>
```

`compose()` öffnet eine neue Unterhaltung mit dem Text im Nachrichtenfeld. Der Besucher kann ihn ändern, und nichts
wird gesendet, bevor er es selbst sendet. Bereits getippter Text bleibt stehen, Ihrer kommt darunter. Schließt sich
das Panel, kehrt der Fokus zu Ihrer Schaltfläche zurück.

In React nimmt `<YuvaChat>` aus `useyuva/react` die Attribute als Props:

```tsx
import { useRef } from "react";
import { YuvaChat, type YuvaChatHandle } from "useyuva/react";

function Support() {
  const chat = useRef<YuvaChatHandle>(null);
  return (
    <>
      <button onClick={() => chat.current?.compose({ text: "Hello" })}>Contact us</button>
      <YuvaChat ref={chat} server="https://support.example.com" channel="yuva_pk_…" launcher="hidden" />
    </>
  );
}
```

Die Ereignisse sind `onOpen`, `onClose`, `onUnread`, `onConversationStarted` und `onMessageSent`. In Nuxt sendet
`<YuvaChat launcher="hidden" />` `@open`, `@close`, `@unread`, `@conversation-started` und `@message-sent`. In
beiden hat ein Ref `open()`, `close()`, `compose()` und `element`, das `<yuva-chat>` selbst.

## 5. Design und Position

Der Chat folgt der hellen oder dunklen Einstellung des Besuchers. Hat Ihre Website einen eigenen Umschalter, setzen
Sie `theme` auf `light`, `dark` oder `auto` (Standard). Das gilt für den Launcher, das Panel und seine Apps und
ändert sich auch bei geöffneter Seite:

```js
document.querySelector("yuva-chat").setAttribute("theme", "dark");
```

In React und Nuxt ist es die Prop `theme`.

Zwei CSS Custom Properties rücken Launcher und Panel von der Ecke weg, etwa über einen Cookie-Hinweis:

```css
yuva-chat {
  --yuva-offset-x: 24px;
  --yuva-offset-y: 88px;
}
```

`--yuva-offset-x` ist der Abstand von der Seite, an der der Launcher sitzt, `--yuva-offset-y` der von unten. Beide
sind standardmäßig `20px` und brauchen eine Einheit, auch bei null (`0px`). Das Panel wird kleiner, damit es auf dem
Bildschirm bleibt. Auf Telefonen kommen die sicheren Bereiche um Notch und Home-Indikator hinzu, wenn das
Viewport-Meta-Tag Ihrer Seite `viewport-fit=cover` enthält. Das Layout `embedded` und das bildschirmfüllende Panel
auf Bildschirmen bis 480 px Breite nutzen die Abstände nicht.

## Was Besucher sehen

Das Panel öffnet mit einem Startbildschirm: wer erreichbar ist, die letzte Unterhaltung zum
Weitermachen und eine Schaltfläche für eine neue Nachricht. Eine Unterhaltung zeigt Tagestrenner,
Zeilen wie "ist beigetreten" und "geschlossen", Anhangskarten (wird hochgeladen, fehlgeschlagen,
gesendet), eine Tippanzeige, "Gelesen" unter der letzten vom Team gelesenen Nachricht und eine
Schaltfläche "Zur neuesten Nachricht" mit der Zahl ungelesener Nachrichten, wenn ein Besucher nach
oben gescrollt hat. Das Eingabefeld nimmt Dateien, eingefügte Bilder und, wo der Browser es erlaubt,
einen Screenshot der Seite entgegen. Dateien lassen sich auch auf eine offene Unterhaltung ziehen, die dann "Dateien
zum Anhängen ablegen" anzeigt. Eine Nachricht fasst bis zu 10 Dateien.

Außerhalb der Geschäftszeiten des Posteingangs sagen der Startbildschirm und die Kopfzeile einer Unterhaltung, wann Ihr
Team zurück ist, zum Beispiel "Wir sind nicht da. Morgen um 09:00 zurück": heute, morgen, innerhalb von sechs Tagen der
Wochentag, sonst das Datum, in der Sprache und Zeitzone des Besuchers. Geschlossene Tage werden übersprungen. Zu diesem
Zeitpunkt liest das Widget seine Einstellungen neu. Ohne wöchentliche Zeiten, oder wenn währenddessen niemand online
ist, zeigt eine Unterhaltung in einem `live`-Posteingang nur "Wir sind gerade nicht da".

Der Startbildschirm öffnet außerdem Apps im selben Panel, jede nur, wenn der Kanal hat, was sie
braucht, und lädt sie erst bei der ersten Nutzung. **Feedback** sendet eine Kategorie, Text und
Dateien als Feedback-Unterhaltung, die der Besucher in seinen Nachrichten findet. **Status** zeigt
die veröffentlichte Statusseite der Inbox: den Gesamtzustand, die Komponenten mit ihren letzten
60 Tagen sowie offene und aktuelle Störungen. **Updates erhalten** meldet den Besucher bei den
öffentlichen Mailinglisten der Inbox an und sendet den Einwilligungstext, wie er angezeigt wurde. **Hilfecenter** erscheint, wenn die Inbox ein
veröffentlichtes [Hilfecenter](help-center.md) hat, zusammen mit einem Suchfeld auf der Startseite:
Es zeigt die Artikel, die zur Seite des Besuchers passen, die beliebten und die Sammlungen, öffnet
Artikel im Panel mit „War das hilfreich?“ (nach Nein fragt sie, [was gefehlt hat](help-center.md#im-web-widget)) und endet mit einer Schaltfläche „Schreiben Sie uns“. Eine
Unterhaltung, die nach dem Lesen eines Artikels beginnt, hält ihn fest, und ein Artikel, den Ihr Team
in einer Antwort sendet, öffnet sich in derselben App. **Roadmap** erscheint, wenn der Posteingang ein öffentliches [Roadmap-Board](roadmap-board.md) hat: Ideen nach Phase und Stimmen, eine Idee mit ihren Antworten und Idee vorschlagen. Abstimmen und Vorschlagen erfordern eine Anmeldung, die das Leserfenster öffnet, sofern der Besucher kein Identitäts-Token hat. **Neuigkeiten** erscheint, wenn der Posteingang einen veröffentlichten [Neuigkeiten](whats-new.md)-Changelog mit einem Eintrag hat: eine Kachel mit der Zahl ungelesener Einträge, dann die Einträge, neueste zuerst, mit Labels, Datum, Bild und Text.

Während ein Besucher die erste Nachricht einer neuen Unterhaltung schreibt, schlägt das Widget über dem
Nachrichtenfeld bis zu drei Artikel aus dem Hilfecenter vor. Es sucht, sobald mindestens 12 Zeichen geschrieben
sind und das Tippen 0,6 Sekunden pausiert. Ein Artikel öffnet sich im Panel, Zurück führt zum nicht gesendeten Text,
und die Unterhaltung hält den Artikel fest. Der Besucher kann die Vorschläge schließen, bis diese Unterhaltung
beginnt. Dafür gehen die ersten 200 Zeichen des geschriebenen Texts an die Hilfesuche Ihres Yuva-Servers, bevor der
Besucher die Nachricht sendet. Die Suche legt weder Sitzung noch Kontakt an und wird im Bericht des Hilfecenters
nicht gezählt. Ohne veröffentlichtes Hilfecenter wird nichts gesucht.

Eine Nachricht, die ein Mitglied entfernt hat, erscheint als „Diese Nachricht wurde entfernt“, in der Unterhaltung
und in ihrer Vorschau in der Unterhaltungsliste, und ändert sich live, solange das Panel offen ist.

Auf den gewählten Seiten erscheint über dem geschlossenen Launcher eine [proaktive Nachricht](#proaktive-nachrichten) im
Aussehen einer Antwortvorschau: der Name Ihres Produkts und die ersten zwei Zeilen des Texts. Nötig sind ein sichtbarer
Launcher und ein Besucher, der chatten darf, und es darf weder eine Antwortvorschau zu sehen sein noch eine Unterhaltung
geben, die nicht geschlossen ist. Die Verzögerung zählt nur die Zeit, in der die Seite sichtbar ist; ein anderer Pfad startet
sie neu, auch auf Websites, die Seiten ohne Neuladen wechseln. Es erscheint immer nur eine Nachricht: die erste fällige in Ihrer
Reihenfolge. Das Öffnen beginnt noch keine Unterhaltung: Der Text steht als Nachricht Ihres Teams in einer neuen
Unterhaltung, und erst die Antwort des Besuchers legt Sitzung, Kontakt und Unterhaltung an. Wer eine Nachricht öffnet, den
Chat öffnet, während sie zu sehen ist, oder sie schließt, sieht sie in diesem Browser erst wieder, wenn Sie den Text, eine
Übersetzung oder eine Seite ändern; nach dem Schließen erscheint in diesem Tab keine weitere. Einstellungen, die älter als
fünf Minuten sind, werden vor dem Anzeigen neu gelesen.

Ist das [Formular vor dem Chat](#kanaleinstellungen) an, fragt das Widget anonyme Besucher nach Name, E-Mail-Adresse
oder beidem:

- **Vor der ersten Nachricht**, über dem Nachrichtenfeld einer neuen Unterhaltung. Senden geht erst, wenn die
  Pflichtfelder ausgefüllt sind. Die Angaben werden direkt vor der Nachricht gespeichert; wer geht, ohne zu schreiben,
  legt keinen Kontakt an.
- **Nach der ersten Nachricht**, am Ende der Unterhaltung, mit Speichern und, wenn nichts Pflicht ist, Überspringen.
  Ein Pflichtfeld hält weitere Nachrichten zurück, bis es gespeichert ist.

Angemeldete Nutzer und bereits bekannte Angaben fragt es nie ab. Lassen sich die Angaben nicht speichern, bleibt die
Nachricht mit dem Grund in ihrem Feld.

Ist niemand erreichbar und fragt der Kanal nach einer E-Mail-Adresse, bittet die Unterhaltung darum, sofern der
Besucher noch keine angegeben hat.
Nach dem Speichern sagt sie, dass ein Bestätigungslink verschickt wurde (mit Adresse ändern und
Erneut senden), fragt erneut, wenn die Adresse unzustellbar war oder der Link bei offener Seite
nach 24 Stunden ablief, und zeigt nach der Bestätigung eine unauffällige Zeile. Das Panel folgt
`prefers-color-scheme`, sofern Sie kein [`theme`](#5-design-und-position) setzen, nutzt die Launcher-Farbe des
Kanals als Akzent und die Geist-Schrift der Seite, falls vorhanden, sonst die Systemschrift.

Antworten gehen an eine eingegebene Adresse erst per E-Mail, nachdem der Besucher sie bestätigt hat: Jeder kann
jede Adresse eingeben, also geht vorher nichts außer dem Bestätigungslink an sie. Bestätigungslinks sind
begrenzt: 3 pro Tag und Adresse aus einem Netz, 10 pro Tag und Adresse serverweit, 6 pro Tag und Besucher, 30
pro Tag und Netz und Workspace und 2.000 pro Tag und Workspace. Hält ein Limit einen Link zurück, geht keiner
raus, und `email_confirmation` des Besuchers hat den Zustand `limited`
([Details](headless.md#name-und-e-mail-adresse-des-besuchers)). Ein `email` in einem Identity-Token, das Ihr Backend
nicht als `email_verified` markiert hat, bekommt auf dieselbe Weise einen Bestätigungslink, während
`email_verified: true` es sofort zur Adresse des Besuchers macht.

Der Chat bleibt im selben Browser-Tab von Seite zu Seite beim Besucher: Lädt die nächste Seite, ist ein offenes
Fenster wieder in derselben Ansicht offen, und nicht gesendeter Text steht wieder in seiner Unterhaltung.
Angehängte Dateien bleiben nicht erhalten. Gibt es eine Unterhaltung oder App nicht mehr, öffnet sich die
Startansicht. Bei angemeldeten Nutzern wartet das, bis die Seite das Identitäts-Token geliefert hat. Das Layout
`embedded` stellt Ansicht und Text wieder her.

Im Panel sehen Mitglieder neben der Unterhaltung unter „Links“ die Seite, auf der sie begann, als „Seite“. Schreibt der
Besucher von einer anderen Seite, führt „Letzte Seite“ darunter zur Seite seiner neuesten Nachricht; das ändert sich
auch, während die Unterhaltung geöffnet ist. Frühere Seiten werden nicht gespeichert.

## KI-Agent

Beantwortet im Chat-Kanal der [KI-Agent](ai-agent.md) selbst, sagt das Widget vor der ersten Nachricht „Zuerst antwortet
ein KI-Agent.“, mit Ihrem Datenschutzlink, und kennzeichnet seine Nachrichten mit „KI“. Wenn Sie Kunden zuerst fragen,
wählt der Besucher „KI-Agenten fragen“ oder „Mit einer Person sprechen“; eine Nachricht ohne Wahl geht an das Team.
Während der Agent antwortet, steht „Mit einer Person sprechen“ unter dem Nachrichtenfeld. Im Einbettungscode ist nichts
einzustellen.

## Antworten bei geschlossenem Chat

Eine neue Antwort eines Mitglieds oder Bots erreicht auch Besucher, die gerade nicht auf den Chat schauen:

- **Vorschau.** Über dem geschlossenen Launcher zeigt eine kleine Sprechblase, wer geschrieben hat, und zwei Zeilen
  des Texts („Anhang“, wenn es keinen gibt), immer nur die neueste Antwort. Ein Klick öffnet diese Unterhaltung; der
  Besucher kann die Vorschau schließen. Sie verschwindet, wenn die Antwort gelesen, geschlossen oder entfernt wird,
  auch in einem anderen Tab. Nach dem Laden einer Seite erscheint sie für eine Unterhaltung, deren ungelesene Antwort
  noch nicht gezeigt oder geschlossen wurde. Mit `launcher="hidden"` und im Layout `embedded` gibt es keine Vorschau.
- **Seitentitel.** Solange der Tab im Hintergrund ist, beginnt der Titel mit der Zahl ungelesener Unterhaltungen:
  `(2) Preise`. Er wird zurückgesetzt, wenn der Besucher zurückkehrt oder sie gelesen hat; ein Titel, den Ihre Seite
  inzwischen setzt, bleibt.
- **Ton.** Aus, bis Sie [Antwortton](#kanaleinstellungen) einschalten. Ein kurzer Ton erklingt, wenn der Chat
  geschlossen oder der Tab im Hintergrund ist, einmal pro Antwort, egal wie viele Tabs offen sind. Browser erlauben das
  erst, nachdem der Besucher auf der Seite geklickt oder getippt hat. Eine Schaltfläche im Kopf der Startansicht
  schaltet ihn stumm, und der Browser merkt sich das.

Das Widget fragt nie nach der Benachrichtigungsberechtigung des Browsers.

## Tastatur und Screenreader

- Die Vorschau einer Antwort kommt in der Tab-Reihenfolge vor dem Launcher, wird einmal zurückhaltend angesagt und
  nimmt nie den Fokus. `Escape` schließt sie.
- Wird das Fenster über den Launcher, `open()` oder `openApp()` geöffnet, wandert der Fokus hinein: in einer
  Unterhaltung in das Nachrichtenfeld, sonst auf die Überschrift der Ansicht oder ihr erstes Bedienelement. Jede
  neue Ansicht macht es ebenso; eine neue Nachricht oder eine geänderte Einstellung lässt den Fokus, wo er ist.
- `Escape` schließt das Fenster vom Fenster und vom Launcher aus, und der Fokus kehrt zum Launcher zurück. In
  einem Suchfeld mit Text leert das erste `Escape` das Feld.
- Auf Bildschirmen bis 480 px Breite verdeckt das offene Fenster die Seite: Es ist ein modaler Dialog, und
  `Tab` bleibt darin.
- Beim Laden Ihrer Seite nimmt nichts den Fokus: weder das Layout `embedded` noch das Attribut `open` noch ein von
  der vorigen Seite wiederhergestelltes Fenster. Auch wenn Sie `open` später setzen, wandert der
  Fokus nicht; rufen Sie dafür `open()` auf.

## Was das Widget speichert

Das Widget hält seine Sitzung im `localStorage` Ihrer Seite, damit die Unterhaltung eines Besuchers
ein Neuladen übersteht, und den Zustand des offenen Chats im `sessionStorage`, der mit dem Tab endet.
Alles gehört zum Origin Ihrer Seite.

| Schlüssel | Inhalt |
|---|---|
| `yuva:<channel>` | Das Sitzungs-Token mit Ablauf, die anonyme Besucher-ID und der Zustand des Launchers. |
| `yuva:<channel>:tab` (`sessionStorage`) | Ob das Fenster offen ist, seine Ansicht, der nicht gesendete Text jeder Unterhaltung (je bis zu 65.536 Zeichen), ob Artikelvorschläge geschlossen wurden, ob das Formular vor dem Chat gespeichert oder übersprungen wurde (nie das darin Eingegebene), die proaktive Nachricht, auf die gerade geantwortet wird, und das `sub` des Identitäts-Tokens. Ohne `sessionStorage` wird nichts wiederhergestellt. |
| `yuva:<channel>:replies` | Für bis zu 50 Unterhaltungen die Zeit der letzten gezeigten, geschlossenen oder gelesenen Antwort, die Zeit der letzten Antwort mit Ton und ob der Besucher den Ton stummgeschaltet hat. Kein Nachrichtentext. |
| `yuva:<channel>:proactive` | ID und `revision` von bis zu 50 proaktiven Nachrichten, die der Besucher geöffnet oder geschlossen hat. Derselbe Schlüssel im `sessionStorage` hält fest, dass in diesem Tab eine geschlossen wurde. |
| `yuva:reader:<server> <channel>` | Das Leser-Token, nachdem sich ein Leser auf einer Dokumentationsseite angemeldet hat. |

Die Token sind zufällige Zeichenfolgen, die Yuva nur als Hash speichert und jederzeit beenden kann. Da
der Speicher zu Ihrem Origin gehört, kann ein in Ihre Seite eingeschleustes Skript (XSS) sie lesen und
als dieser Besucher handeln, bis das Token abläuft oder beendet wird. Was Sie tun können:

- **Abmelden.** `signOut()` beendet die Sitzung auf dem Server und entfernt sie aus dem Speicher;
  Besucher-ID, Launcher-Zustand, ein stummgeschalteter Ton und die bereits gesehenen proaktiven Nachrichten bleiben. Auch die offene Ansicht, nicht gesendeter Text und angehängte
  Dateien werden gelöscht, ebenso durch das Identitäts-Token eines anderen Nutzers. `readerSignOut()` beendet das Leser-Token und
  leert dessen Schlüssel. Rufen Sie beide auf, wenn sich Ihr Nutzer aus Ihrer App abmeldet.
- **Identitäts-Token nutzen** für angemeldete Nutzer. Ein von Ihrem Backend signiertes
  [kurzlebiges Token](identity.md) belegt, wer der Nutzer ist; die gespeicherte Sitzung ist dann nicht
  das Einzige, was für ihn bürgt.
- **Eine Content Security Policy senden**, die `script-src` auf vertrauenswürdige Quellen beschränkt;
  sie ist der wichtigste Schutz gegen eingeschleuste Skripte.
- **Das Token aus `localStorage` heraushalten**, wenn Sie eine eigene Oberfläche bauen:
  `createYuvaClient()` nimmt eine Option `storage` an, ein beliebiges Objekt mit `getItem` und
  `setItem`, etwa eines, das `sessionStorage` umschließt oder die Werte im Speicher hält. Das Element
  `<yuva-chat>` hat diese Option nicht und nutzt immer `localStorage`; ist `localStorage` nicht
  verfügbar, wird der Arbeitsspeicher genutzt.

## Mit shadcn/ui

Für React-Websites mit [shadcn/ui](https://ui.shadcn.com), die den Chat als eigenen Code haben möchten. Die Blöcke nutzen
denselben Chat-Kanal und seine Einstellungen:

```sh
npx shadcn@latest add https://useyuva.com/r/yuva-chat.json
```

```tsx
import { YuvaChat } from "@/components/yuva-chat";

<YuvaChat server="https://support.example.com" channel="yuva_pk_…" />
```

- **Nächste Öffnung**: Ist der Posteingang geschlossen, sagt die Zeile unter dem Namen wie im Widget, wann Ihr Team zurück
  ist. Der Hook erneuert sie um Mitternacht und liest die Einstellungen neu, wenn der Posteingang öffnet.
- **Formular vor dem Chat**: `YuvaChatComposer` zeigt es über dem Nachrichtenfeld, je nach Kanal vor oder nach der ersten
  Nachricht, mit den Regeln des Widgets. Überspringen und Speichern werden je Kontakt in `sessionStorage` gemerkt
  (`yuva:<Kanal>:pre-chat-skipped`, die ID des Kontakts). Mit einem eigenen Eingabefeld nutzen Sie `asking`,
  `saveDetails()` und `skipDetails()` von `useYuvaChat()`.
- **Sprache**: Die Beschriftungen sind standardmäßig englisch. Übergeben Sie `labels` und dieselbe Sprache als `locale`,
  zum Beispiel `labels={{ awayTomorrow: (time) => … }} locale="de"`.

Wo der Chat steht, entscheidet Ihre Seite; deshalb haben die Blöcke keinen Launcher, keine Antwortvorschau, keinen Ton und
keine proaktiven Nachrichten. Das Formular und die nächste Öffnung brauchen ein `useyuva`, das neuer als 0.8.0 ist. Um
früher installierte Blöcke zu aktualisieren, führen Sie den Befehl mit `--overwrite` erneut aus; er ersetzt Ihre Änderungen
an diesen Dateien.

## Fehlersuche

- **Nichts erscheint**: Die Origin der Seite ist nicht erlaubt (die Konsole nennt sie), oder der
  Schlüssel ist falsch.
- **„Sign in to chat with us.“**: Der Kanal ist für anonyme Besucher geschlossen, und es wurde kein
  Token übergeben.

## Websites, auf denen das Widget geladen wurde

Prüfen Sie nach dem Einbetten, dass das Widget Ihre Website erreicht hat: Für einen Chat-Kanal listet
`GET /v1/channels/{channelId}` (und `GET /v1/inboxes/{inboxId}/channels`) `origins_seen`, die Web-Origins, von denen das
Widget geladen wurde, zuletzt gesehene zuerst, jeweils mit `origin`, `allowed`, `first_seen_at` und `last_seen_at`. Das
Panel zeigt es im Setup als „Chat auf Ihrer Website geladen“ und bietet an, einen abgelehnten Origin zu erlauben.

- Ein erlaubter Origin wird erfasst, wenn das Widget dort lädt oder einen Chat startet. Ein abgelehnter wird erfasst,
  wenn eine Seite mit gültigem Kanalschlüssel abgewiesen wird: Tragen Sie ihn bei den erlaubten Origins ein, und er
  wird erlaubt.
- Nur `https`-Origins, die nicht Ihr eigener Server sind, werden erfasst, nie etwas über den Besucher. Ein Kanal behält
  höchstens 20 abgelehnte Origins, und ein 90 Tage nicht gesehener Origin entfällt. `last_seen_at` rückt höchstens
  einmal pro Stunde vor.
- Owner, Admins und Schlüssel mit `inboxes:read` sehen die Liste. Eine Echtzeitnachricht vom Typ `channel.origin_seen`
  kommt, wenn ein Origin zum ersten Mal gesehen wird und wenn er zwischen abgelehnt und erlaubt wechselt. Sie ist kein
  Webhook.

## Referenz

### Attribute

| Attribut | Bedeutung |
|---|---|
| `channel` | Der öffentliche Schlüssel des Chat-Kanals. Pflicht. |
| `server` | URL des Yuva-Servers. Standard ist die Herkunft von `yuva.js`. |
| `layout` | `launcher` (Standard) oder `embedded` für einen Verlauf in Ihrer Seite; geben Sie ihm eine Höhe. |
| `launcher` | `hidden`: kein schwebender Launcher; öffnen Sie den Chat mit den Methoden unten. |
| `theme` | `light`, `dark` oder `auto` (Standard, die Einstellung des Besuchers). Ändert sich live. |
| `locale` | Eine der [47 Sprachen](#sprachen), etwa `en`, `tr`, `de`, `pt-BR` oder `ar`. Standard ist die Sprache des Browsers; eine Sprache, die Yuva nicht hat, fällt auf Englisch zurück. Die Begrüßung des Kanals richtet sich danach, auch wenn Sie das Attribut bei geöffneter Seite ändern. |
| `dir` | `ltr` oder `rtl`. Standard ist die Schreibrichtung der Sprache. |
| `identity-token` | Ein Token als String; `setIdentityToken` ist meist besser. |
| `open` | Vorhanden: Das Fenster ist offen. Es öffnet sich, ohne den Fokus zu nehmen. |
| `app-version`, `build` | Version Ihrer Website oder App, gesendet mit den [App- und Geräteangaben](headless.md). |
| `client-info` | `off`: Es werden keine App- und Geräteangaben gesendet und mit späteren Nachrichten keine Seite; eine neue Unterhaltung nennt weiterhin die Seite, auf der sie beginnt. |

### Sprachen

Das Widget spricht 47 Sprachen: `en`, `tr`, `de`, `fr`, `fr-CA`, `es`, `es-MX`, `pt-BR`, `pt-PT`, `it`, `nl`, `sv`, `da`, `nb`, `fi`, `pl`, `cs`, `sk`, `sl`, `hr`, `hu`, `ro`, `ca`, `ja`, `ko`, `zh-Hans`, `zh-Hant`, `ru`, `uk`, `el`, `id`, `ms`, `ar`, `he`, `ur`, `hi`, `bn`, `mr`, `pa`, `gu`, `or`, `kn`, `ml`, `ta`, `te`, `th`, `vi`. Arabisch, Hebräisch und Urdu werden von rechts nach links gesetzt. Ein Tag wie `pt-BR`, `zh-TW` oder `es-AR` wählt die nächstliegende davon; `no` und `nn` nutzen `nb`. Eine Sprache, die nicht in der Liste steht, fällt auf Englisch zurück.

### Methoden und Ereignisse

| Member | Bedeutung |
|---|---|
| `open()`, `close()`, `toggle()`, `isOpen` | Das Fenster des Launchers. |
| `compose({ text? })` | Öffnet eine neue Unterhaltung mit `text` im Nachrichtenfeld; er wird nie von selbst gesendet. |
| Ereignisse `yuva-open`, `yuva-close` | Das Fenster des Launchers wurde geöffnet oder geschlossen. Das Layout `embedded` sendet sie nicht. |
| Ereignis `yuva-conversation-started` | Der Besucher hat eine Unterhaltung begonnen, auch über die Feedback-App; `detail.conversationId`. |
| Ereignis `yuva-message-sent` | Der Server hat eine in diesem Tab gesendete Nachricht des Besuchers, auch die erste einer Unterhaltung; `detail.conversationId`. |
| `unread`, Ereignis `yuva-unread` | Noch nicht gesehene Antworten; das Ereignis hat `detail.count`. |
| `setIdentityToken(fn)`, `signOut()` | Angemeldete Nutzer, wie oben. |
| `rate(conversationId, "good" \| "bad", comment?)` | Bewertet eine geschlossene Unterhaltung; `409 already_rated` oder `rating_unavailable`, wenn das nicht geht. |
| `openApp(kind, params?)` | Öffnet das Panel in einer App: `"help"` (`{ article }` oder `{ query }`), `"feedback"`, `"status"`, `"subscribe"`, `"roadmap"` (`{ idea }` öffnet diese Idee) oder `"whats-new"` (`{ entry }` öffnet diesen Eintrag). |

Ereignisse enthalten nie den Nachrichtentext. Alle außer `yuva-unread` steigen auf, Sie können also auf `document`
lauschen; auf `yuva-unread` lauschen Sie am Element selbst.

### Kanaleinstellungen

| Einstellung (API-Feld) | Bedeutung |
|---|---|
| Allowed origins (`allowed_origins`) | 1 bis 20 Origins, exakt verglichen. |
| Anonymous visitors (`allow_anonymous`) | Besucher ohne Identitäts-Token dürfen chatten. |
| Offline nach einer E-Mail-Adresse fragen (`ask_email_offline`) | Fragt nach einer Adresse, wenn niemand erreichbar ist. Ungelesene Antworten werden nach `YUVA_CHAT_EMAIL_DELAY` (Standard 5 Minuten) per E-Mail geschickt. Braucht einen E-Mail-Kanal im Posteingang. |
| Greeting (`greeting`) | Wird vor der ersten Nachricht angezeigt. |
| Begrüßung je Sprache (`greeting_translations`) | Bis zu 50 Texte je Sprach-Tag, etwa `{"tr": "Merhaba", "pt-BR": "Olá"}`; alle anderen Sprachen sehen `greeting`, das dann Pflicht ist. Es entscheidet das `locale` des Widgets, sonst die Sprache des Browsers: `pt-BR` nimmt einen Text für `pt`, wenn es keinen eigenen gibt. |
| Launcher (`launcher`) | `position` und `color` (`#rrggbb`). |
| Updates ankündigen (`announce_updates`) | Standardmäßig aus. Der Launcher zeigt die Zahl ungelesener [Neuigkeiten](whats-new.md#4-im-widget)-Einträge, solange keine Nachrichten ungelesen sind. |
| Vorschau neuer Antworten anzeigen (`reply_preview`) | Standardmäßig an. Zeigt eine [Vorschau](#antworten-bei-geschlossenem-chat) neuer Antworten über dem geschlossenen Launcher. |
| Ton bei neuen Antworten abspielen (`reply_sound`) | Standardmäßig aus. Spielt bei einer neuen Antwort einen kurzen [Ton](#antworten-bei-geschlossenem-chat), den der Besucher stummschalten kann. |
| Protokoll per E-Mail (`transcript`) | Standardmäßig an. Besucher können sich eine Kopie einer Unterhaltung [schicken lassen](#protokolle), nur an eine bestätigte Adresse. Braucht einen E-Mail-Kanal im Posteingang. Im Panel mit **Besucher können sich die Unterhaltung per E-Mail schicken**, sonst über die API oder [MCP](mcp.md). |
| Nach Namen fragen, Nach E-Mail fragen, Wann gefragt wird (`pre_chat`) | Das Formular vor dem Chat, standardmäßig aus. `name` und `email` sind jeweils `off`, `optional` oder `required`; `timing` ist `before_first_message` oder `after_first_message`. Fragt nur anonyme Besucher. Antworten erreichen eine eingegebene Adresse nur, wenn der Posteingang einen E-Mail-Kanal hat. Der Server lehnt eine Nachricht ohne diese Angaben nie ab. Siehe [was Besucher sehen](#was-besucher-sehen). |

Im Panel ändern Inhaber und Admins diese Einstellungen auf der Seite des Kanals, unter Kanäle in den Einstellungen
des Produkts. „Begrüßung je Sprache“ steht unter der Begrüßung: Sprache hinzufügen, Text schreiben und speichern.
Die eigene Begrüßung des Produkts und ihre Sprachen stehen unter Chat in den Einstellungen des Produkts; ein Kanal mit
eigener Begrüßung nutzt nur seine eigenen Texte. Agenten mit Zugriff auf den Posteingang sehen dieselben Seiten schreibgeschützt.

Über die API: `POST /v1/inboxes/{inboxId}/channels` mit `kind: "chat"` und einem `chat`-Objekt, als
Inhaber oder Admin.

Ein Chat-Kanal kann mit `attachments` auch die [Datei-Grenzen](configuration.md#dateien-und-speicher) des Servers
einengen. Das Widget liest sie: Es lehnt eine zu große oder falsche Datei vor dem Upload mit einem Hinweis ab, beschränkt
die Dateiauswahl auf die erlaubten Typen und blendet die Anhang-Schaltfläche und die Screenshot-Auswahl aus,
wenn kein Typ erlaubt ist. Für abgelegte Dateien gelten dieselben Regeln; ist kein Typ erlaubt, wird nichts
hinzugefügt. Inhaber und Admins stellen sie im Panel in den Einstellungen des Kanals unter Anhänge ein.

### Protokolle

Besucher können sich eine Kopie einer Unterhaltung per E-Mail schicken lassen: In einer offenen Unterhaltung steht unter
„Weitere Optionen“ in der Kopfzeile „Diese Unterhaltung per E-Mail erhalten“.

- An eine bestätigte Adresse geht sie sofort, und das Widget zeigt „Gesendet an“ mit der Adresse.
- Ohne bestätigte Adresse fragt das Widget nach einer; eine früher eingegebene ist schon eingetragen. Danach zeigt es
  „Bestätigen Sie den Link in Ihrer E-Mail“. Bestätigt der Besucher bei offener Unterhaltung, wird daraus „Gesendet an“.
- „Versuchen Sie es später erneut“: Eine Grenze ist erreicht, für Protokolle oder für Bestätigungslinks. „Diese Adresse kann
  keine E-Mails empfangen“: E-Mails an sie kamen zurück oder wurden als Spam gemeldet; der Besucher kann eine andere eingeben.

Ihr eigener Chat ruft `sendTranscript()` des [Headless-Clients](headless.md#protokolle-und-geteilte-unterhaltungen) oder die
Client-API mit dem Sitzungstoken des Besuchers auf:

```sh
curl -X POST https://support.example.com/client/v1/conversations/$ID/transcript \
  -H "Authorization: Bearer $SESSION_TOKEN" -H "Origin: https://www.example.com" \
  -H "Content-Type: application/json" -d '{"email": "jane@example.com"}'
```

- `{"state": "sent"}`: Die Adresse ist bestätigt, oder `email` fehlt und der Besucher hat eine bestätigte Adresse.
- `{"state": "confirm_email"}`: Der Besucher öffnet zuerst den Bestätigungslink, der an die Adresse ging; danach wird
  das Protokoll gesendet. An eine Adresse, die niemand bestätigt hat, geht nichts aus der Unterhaltung.

Das Widget bietet es nur an, solange `chat.transcript` des Posteingangs in der Sitzung `true` ist, und Ihr Chat sollte es ebenso halten: Die Einstellung ist an, und
der Posteingang hat einen E-Mail-Kanal, der senden kann. Ein Besucher erhält höchstens 3 am Tag pro Unterhaltung und
5 am Tag insgesamt. In den mobilen SDKs gibt es keine Protokolle. Was ein Protokoll enthält, steht unter
[Ein Protokoll senden](email.md#ein-protokoll-senden).

### Proaktive Nachrichten

Ein Chat-Kanal kann bis zu 20 Nachrichten für Besucher bestimmter Seiten enthalten, etwa „Fragen zu einem Tarif?“ auf
`/pricing`. Inhaber und Admins verwalten sie im Panel unter „Proaktive Nachrichten“ auf der Seite des Kanals; Agenten
können sie dort lesen. Das Launcher-Layout [zeigt sie an](#was-besucher-sehen).

Legen Sie eine Nachricht mit Name, Text, Seiten und Verzögerung an, bei Bedarf mit dem Text in weiteren Sprachen. Der
Schalter in ihrer Zeile schaltet sie sofort ein oder aus. Um die Reihenfolge zu ändern, ziehen Sie eine Zeile am Griff,
drücken auf dem Griff Alt mit den Pfeiltasten oder nutzen das Menü der Zeile, das auch bearbeitet und löscht. Jede
Zeile zeigt, wie viele Unterhaltungen die Nachricht begonnen hat.

Inhaber, Admins und Schlüssel mit `inboxes:manage` verwalten sie auch über die API oder [MCP](mcp.md):

```sh
curl -X POST "$YUVA_URL/v1/channels/$CHANNEL_ID/proactive-messages" \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"name": "Pricing", "text": "Questions about a plan?", "url_patterns": ["/pricing"], "delay_seconds": 20}'
```

| Feld | Bedeutung |
|---|---|
| `name` | 1 bis 80 Zeichen, nur für Ihr Team. |
| `text` | Was Besucher sehen: 1 bis 500 Zeichen reiner Text. |
| `translations` | Der Text je Sprach-Tag, wie bei `greeting_translations`; alle anderen Sprachen sehen `text`. |
| `url_patterns` | 1 bis 10 Pfade. Jeder beginnt mit `/` und wird mit dem ganzen Pfad verglichen, ohne Query und Fragment; `*` steht für beliebige Zeichen, `/billing/*` deckt also alles unter `/billing/` ab. |
| `delay_seconds` | Wie lange der Besucher zuerst eine passende Seite sieht: 0 (Standard) bis 3600. |
| `business_hours_only` | Standardmäßig aus. Nur während der Geschäftszeiten des Posteingangs anbieten. |
| `enabled` | Standardmäßig an. |

`GET` auf demselben Pfad listet sie in ihrer Reihenfolge, jeweils mit `conversations`, der Zahl der Unterhaltungen, die
sie begonnen haben (ohne Papierkorb). Wird eine Nachricht angezeigt oder geschlossen, geht nichts an den Server, daher
gibt es keine Anzeigezahlen. `PATCH` und `DELETE` auf `…/proactive-messages/{proactiveMessageId}` ändern und löschen
eine; `PUT …/proactive-messages/order` mit `{"ids": [...]}`, das alle nennt, setzt die Reihenfolge. `revision` steigt,
wenn sich der Text, eine Übersetzung oder ein Muster ändert.

Die Client-API bietet einem Besucher die aktivierten in `chat.proactive_messages` der Posteingangseinstellungen an, mit dem
Text in seiner Sprache. Antwortet er auf eine, beginnt die Unterhaltung mit ihrem Text als Systemnachricht, damit Ihr Team
sieht, worauf geantwortet wurde; die Aufrufe stehen unter [Headless](headless.md#auf-eine-proaktive-nachricht-antworten).
Spätere Änderungen an der proaktiven Nachricht oder ihr Löschen lassen diesen Text unverändert. Anlegen, Ändern
und Löschen stehen ohne den Text im
[Audit-Log](operations.md#audit-log).
