# Headless

Alles, was Panel und Widget tun, steht auch Ihrem eigenen Code offen: Ihr eigener Posteingang über
`/v1`, Ihr eigener Chat über die Kontakt-API oder ein Bot, der mit Entwürfen antwortet.
Lauffähiger Code liegt unter MIT-Lizenz in [`examples/`](../../examples).

## API-Keys

Ihr Code spricht `/v1` mit einem API-Schlüssel an. Inhaber und Admins legen Schlüssel unter
Settings → API keys an, oder auf dem Server:

```sh
yuva api-key create --workspace <id|name> --name "Support bot" --scope conversations:read --scope messages:write
```

Geben Sie einem Schlüssel nur die [Scopes](#scopes), die er braucht (ohne `--scope` bekommt er
alle); `--inbox <id>` beschränkt ihn auf bestimmte Posteingänge. Jeder Schlüssel ist ein Bot,
dessen Name an allem steht, was er schreibt. Bewahren Sie Schlüssel nur auf Ihren Servern auf.

## Ihre eigene Posteingangs-Oberfläche

Lesen und schreiben Sie Unterhaltungen mit dem typisierten Client (`npm install useyuva`):

```ts
import { createYuvaApi } from "useyuva/api";

const api = createYuvaApi({ server: "https://support.example.com", apiKey: process.env.YUVA_API_KEY! });
const { data } = await api.GET("/v1/conversations", { params: { query: { status: ["open"] } } });
```

In Go: `github.com/productdevbook/yuva/sdk/go/client` ([README](../../sdk/go/README.md)). Andere
Sprachen: der [OpenAPI-Vertrag](../../openapi/openapi.yaml). Eine Oberfläche für Ihr Team kann über
[OAuth](mcp.md#oauth) als das jeweilige Mitglied handeln.

Um Änderungen zu verfolgen, haben Sie zwei Wege:

- **Den Event-Feed abfragen.** Beginnen Sie bei `GET /v1/events/latest`, rufen Sie dann
  `GET /v1/events?after=<position>&limit=100` auf, verarbeiten Sie `events`, speichern Sie `next`
  und wiederholen Sie sofort, solange `has_more` true ist. Siehe
  [`examples/inbox-feed`](../../examples/inbox-feed).
- **Einen WebSocket offen halten** auf `GET /v1/realtime` mit `Authorization: Bearer <key>`.
  Verbinden Sie sich mit `?last_event_id=<last id handled>` neu, um Verpasstes zu bekommen.

## Ihre eigene Chat-Oberfläche

Kontakte nutzen die Kontakt-API (`/client/v1`) mit ihrer eigenen Sitzung, nie mit einem
API-Schlüssel. `createYuvaClient()` kapselt sie ohne DOM, für Browser, Node 22+, Bun, Deno und
Worker:

```ts
import { createYuvaClient } from "useyuva";

const yuva = createYuvaClient({
  server: "https://support.example.com",
  channel: "yuva_pk_…",
  identityToken: () => fetch("/my/yuva-token").then((r) => r.text()),
});

yuva.on("event", (event) => console.log(event.type));
await yuva.connect();
const { conversation } = await yuva.startConversation({ body: "Hello" });
```

Für ein Badge antwortet `GET /client/v1/unread` mit der Sitzung des Kontakts `{"conversations": 2}`: wie viele
seiner Unterhaltungen in diesem Posteingang, Feedback eingeschlossen, eine ungelesene Antwort haben. Mehrere
Antworten in einer Unterhaltung zählen einmal. Fragen Sie erneut, nachdem Sie eine Unterhaltung als gelesen
markiert haben, wenn der Stream `message.created`, `conversation.created` oder `conversation.removed` sendet, und
nach einer neuen Verbindung. Der Frame `read` des Streams sagt, was Ihr Team gelesen hat, und ändert die Zahl nicht.

Eine Unterhaltung, die ein Mitglied gelöscht hat, verschwindet aus `/client/v1`, und der Realtime-Stream sendet
einen `conversation.removed`-Frame (`data: { id }`): Entfernen Sie sie aus Ihrer Liste und schließen Sie sie,
wenn sie offen ist. Eine Nachricht an diese ID startet eine neue Unterhaltung; die `conversation_id` der
Antwort nennt sie. Wird die Unterhaltung wiederhergestellt, kommt sie erneut als `conversation.created`. `createYuvaClient()`
meldet ihn als `conversationRemoved`-Event (`{ id }`), die React-Hooks entfernen die Unterhaltung, und die Swift-
und Kotlin-SDKs senden `YuvaEvent.conversationRemoved(id:)` / `YuvaEvent.ConversationRemoved(id)`.

Wenn ein Mitglied [eine Nachricht entfernt](#eine-nachricht-entfernen), sendet der Stream einen `message.redacted`-Frame;
`data` ist die Nachricht mit `redacted: true`, leerem `body` und ohne Anhänge: ersetzen Sie sie an Ort und Stelle
und zeigen Sie "Diese Nachricht wurde entfernt". Dieselbe Nachricht trägt auch in einem späteren Replay oder einer
Liste `redacted: true`. `createYuvaClient()` reicht den Frame im Event `event` weiter, die React-Hooks aktualisieren
die Nachricht, und die Swift- und Kotlin-SDKs senden `YuvaEvent.messageRedacted(_:)` / `YuvaEvent.MessageRedacted(message)`.

### Der KI-Agent

Beantwortet im Kanal der [KI-Agent](ai-agent.md) selbst, sagt die Kontakt-API das: `ai` am Postfach (`name`, `now`,
`ask_consent`, `privacy_url`), `ai_handling` an der Unterhaltung und `ai: true` am Autor seiner Nachrichten. Beim Anlegen
einer Unterhaltung oder Senden einer Nachricht hält `ai_consent: true` die Zustimmung fest, und `ask_person: true`
übergibt; senden Sie die Bitte auch als Text. Zeigen Sie das Label „KI“ und bieten Sie „Mit einer Person sprechen“ an,
solange `ai_handling` wahr ist.

### Grenzen der Live-Verbindung

`GET /client/v1/realtime` begrenzt, was ein Besucher oder eine Adresse offen halten kann:

| Limit | Wert |
|---|---|
| Offene Verbindungen | 20 pro Sitzung und 200 pro Adresse, auf jedem Server |
| Neue Verbindungen | 30 pro Minute und Sitzung und 120 pro Minute und Adresse; mehr antwortet `429 rate_limited` mit `Retry-After`, was ein Browser als geschlossenen Socket (1006) meldet |

Eine Verbindung über dem Limit offener Verbindungen wird angenommen und sofort mit dem Code `1013` und dem Grund
`too_many_connections;retry_after=30` geschlossen; offene Verbindungen bleiben. Warten Sie mindestens so viele
Sekunden, warten Sie bei Wiederholung länger und verbinden Sie sich erst wieder, wenn die Seite oder App
wieder genutzt wird.

Eine Verbindung spielt höchstens 1.000 Ereignisse erneut ab und nichts von vor dem Erstellen ihrer Sitzung.
Liegen zwischen `last_event_id` und jetzt mehr, sendet sie `resync_required`: Laden Sie über HTTP neu, wie bei
einer abgelaufenen Position.

### Sprache des Besuchers

Senden Sie die Sprache des Besuchers als `Accept-Language` mit den Anfragen an `/client/v1`. `inbox.chat.greeting`
und `inbox.branding.greeting` enthalten dann die Begrüßung in dieser Sprache (`de-AT` nimmt auch einen Text für
`de`), sonst die Standardbegrüßung. Ein Browser kann bei einem WebSocket keine Header setzen; geben Sie
`GET /client/v1/realtime` deshalb denselben Tag als `?locale=` mit: Die `inbox.updated`-Ereignisse verwenden ihn.
Ein Wert, der kein Sprach-Tag ist, ergibt `400`. `createYuvaClient({ locale })` erledigt beides. `setLocale(locale)`
ändert die Sprache später und verbindet neu; rufen Sie `refresh()` oder `channelSettings()` auf, um die Einstellungen
in der neuen Sprache zu bekommen. Das Widget sendet sein eigenes `locale`.

Die Texte setzen Sie mit `greeting_translations` neben `greeting`, in `chat` eines Chat-Kanals oder in `branding`
eines Posteingangs: ein Objekt von Sprach-Tag zu Text, höchstens 50 mit je bis zu 500 Zeichen. Die Begrüßung des
Kanals geht der des Posteingangs vor. Ein Update ohne das Feld behält die Texte, `{}` löscht sie; `greeting` darf
nicht leer sein, solange es Texte gibt.

### Name und E-Mail-Adresse des Besuchers

Fragt ein Chat-Kanal danach, steht das in `inbox.chat.pre_chat` der Sitzungs- und Kanalantworten: `name` und
`email` sind jeweils `off`, `optional` oder `required`, `timing` ist `before_first_message` oder
`after_first_message`. Sind beide `off`, fehlt das Feld. Ihr Client fragt danach und setzt `required` durch; der
Server lehnt eine Nachricht ohne die Angaben nie ab. Senden Sie eine oder beide mit `PUT /client/v1/contact`:

```bash
curl -X PUT https://support.example.com/client/v1/contact \
  -H "Authorization: Bearer $SESSION_TOKEN" -H "Origin: https://www.example.com" \
  -H "Content-Type: application/json" \
  -d '{"name": "Ada Lovelace", "email": "ada@example.com"}'
```

Mit `createYuvaClient()` ist das `yuva.updateContact({ name, email })`.

- Die Antwort ist der Kontakt. Der Name gilt nur, solange der Kontakt keinen hat oder noch den, den der Besucher
  zuvor eingegeben hat: Ein von Ihrem Team vergebener Name bleibt und steht in der Antwort.
- `403 forbidden`: Der Kanal fragt nicht nach diesem Feld, oder ein angemeldeter Kontakt hat einen Namen gesendet
  (ihn benennt das [Identity-Token](identity.md)). Nichts wird gespeichert; blenden Sie das Formular aus und machen
  Sie weiter.
- `email` ist auch bei aktivem `ask_email_offline` erlaubt und wird wie jede eingegebene Adresse behandelt:

Eine Adresse, die ein Besucher eingibt (`PUT /client/v1/contact` oder `PUT /client/v1/contact/email`, das Feedback-Formular oder ein
unbestätigtes `email` in einem [Identity-Token](identity.md)), wird getrennt gehalten. Nur ein
Bestätigungslink geht an sie, und Antworten werden erst nach der Bestätigung per E-Mail gesendet.
`email_confirmation` am Kontakt zeigt den Stand:

| `state` | Bedeutung |
|---|---|
| `sent` | Ein Link ging raus und ist weder bestätigt noch zurückgekommen; `expires_at` ist der Ablauf (24 Stunden). |
| `undeliverable` | Der Link oder eine frühere E-Mail kam zurück: Fragen Sie nach einer anderen Adresse. |
| `confirmed` | Die Adresse ist jetzt das `email` des Kontakts. |
| `limited` | Es ging kein Link raus, weil die Adresse, das Netz des Besuchers, der Kontakt oder der Workspace für den Moment sein Limit an Bestätigungs-E-Mails erreicht hat. Sagen Sie das und bitten Sie den Besucher, es später zu versuchen oder eine andere Adresse zu nutzen; sagen Sie nicht, ein Link sei gesendet worden. |

`email_confirmation` fehlt, wenn nichts begonnen wurde: Der Kontakt hat in der letzten Stunde schon drei
Adressen eingegeben, oder die Adresse gehört einem anderen Kontakt des Workspace. Behandeln Sie das in dem,
was Sie dem Besucher zeigen, wie `limited`.

Ein `contact.updated`-Frame auf der Live-Verbindung trägt jede Änderung. Die Limits: 3 pro Tag und Adresse aus
einem Netz, 10 pro Tag und Adresse serverweit, 6 pro Tag und Kontakt, 30 pro Tag und Netz und Workspace und
2.000 pro Tag und Workspace.

### App- und Geräteangaben

Widget und SDKs senden, was der Support für einen Fehlerbericht braucht, ohne dass der Kunde es eintippt,
als `client_info` an `POST /client/v1/session`. Ein `client_info` an `POST /client/v1/conversations` oder
`POST /client/v1/conversations/{id}/messages` (in Multipart ein `client_info`-Teil mit dem JSON-Objekt)
ersetzt ab dieser Anfrage das der Sitzung. Jedes Feld ist optional:

| Feld | Grenze | Beispiel |
|---|---|---|
| `app_version`, `build` | 50 Zeichen | `2.3.1`, `231` |
| `sdk_name`, `sdk_version` | 50 Zeichen | `yuva-js`, `yuva-swift`, `yuva-kotlin`; `0.5.0` |
| `platform` | `ios`, `android` oder `web` | `android` |
| `os`, `os_version` | 50 Zeichen | `Android`, `15` |
| `device_manufacturer`, `device_model` | 100 Zeichen | `samsung`, `SM-S911B` |
| `app_locale`, `device_locale` | 35 Zeichen | `tr`, `tr-TR` |
| `timezone` | 64 Zeichen, eine IANA-Zeitzone | `Europe/Istanbul` |
| `screen` | 50 Zeichen, Breite x Höhe in Pixeln | `1080x2340` |
| `free_storage_mb` | eine ganze Zahl, 0 oder mehr | `5120` |

Werte werden getrimmt, leere Werte gelten als nicht gesendet und unbekannte Schlüssel werden verworfen. Ein
längerer Wert, eine andere `platform` oder ein NUL-Zeichen ergibt `400`, und nichts wird gespeichert. Die
Namen sind die des Feedback-Formulars: `app_version`, `build`, `os`, `os_version` und `device_model`.

Mitglieder lesen den neuesten Wert als schreibgeschütztes `client_info` und `client_info_at` an der
Konversation (`GET /v1/conversations/{id}`) und am Kontakt (`GET /v1/contacts/{id}`, der neueste über alle
seine Konversationen) sowie in den Ereignissen und Webhooks, die sie tragen; `get_conversation` und
`get_contact` über MCP liefern ihn in `customer_content`. `/client/v1` liefert ihn nie. Der Server speichert,
was er bekommt: Um nichts zu senden, übergeben Sie `clientInfo: false` an `createYuvaClient()`, setzen
`client-info="off"` am Widget oder `sendsClientInfo: false` in der Swift- und Kotlin-Konfiguration.

### Die Seite, auf der der Besucher ist

`POST /client/v1/conversations` und `POST /client/v1/conversations/{id}/messages` (JSON oder Multipart) nehmen
`page_url` und `page_title`:

```json
{"body": "Ist die MwSt. enthalten?", "page_url": "https://www.example.com/pricing?plan=pro", "page_title": "Preise"}
```

Der Server speichert die Adresse ohne Query und Fragment, und nur bei einem `chat`-Kanal, der ihren Origin erlaubt.
Alles andere wird verworfen, auch ein Titel über 300 Zeichen: Die Seite führt nie zur Ablehnung einer Nachricht.
Mitglieder lesen die Seite der neuesten Nachricht des Besuchers, die eine trug, als `latest_page` (`url`, `title`,
`seen_at`) an der Konversation, neben `page`, wo sie begann. Nur die letzte Seite wird gespeichert, kein Verlauf, und
sie wird mit der Konversation gelöscht; beim Zusammenführen bleibt die neuere. `conversation.updated` wird gesendet,
wenn sich die Adresse ändert, nicht bei einer weiteren Nachricht von derselben Seite. `/client/v1` liefert sie nie. Das
Widget und `createYuvaClient()` senden die Seite in einem Browser mit jeder Nachricht. `clientInfo: false` oder
`client-info="off"` hält sie aus späteren Nachrichten heraus, nicht aber aus dem Start einer Konversation;
`page_url: null` in `startConversation()` oder `sendMessage()` lässt sie bei dieser einen weg, und eine eigene
`page_url` ersetzt sie.

### Wann das Team zurück ist

Die Einstellungen des Posteingangs (`GET /client/v1/channels/{key}`, die Sitzung und der Frame `inbox.updated`) enthalten
`open_now` und, solange es `false` ist, `opens_at`: den nächsten Beginn der wöchentlichen Geschäftszeiten in UTC.
Geschlossene Tage und Zeitumstellungen in der Zeitzone des Posteingangs sind schon berücksichtigt; zeigen Sie den Zeitpunkt
in Zeitzone und Sprache des Besuchers:

```json
{"open_now": false, "opens_at": "2027-04-26T06:00:00Z"}
```

`opens_at` fehlt, solange der Posteingang geöffnet ist, wenn die wöchentlichen Zeiten aus sind (auch an einem geschlossenen
Tag) oder keine Intervalle haben, wenn er innerhalb von zwei Jahren nicht öffnet, und bei älteren Servern: Sagen Sie dann
nur, dass gerade niemand da ist. Beginn und Ende der Geschäftszeiten senden nichts; lesen Sie die Einstellungen um
`opens_at` neu.

### Protokolle und geteilte Unterhaltungen

Solange `inbox.chat.transcript` `true` ist, kann sich der Besucher eine Kopie einer Unterhaltung
[per E-Mail schicken lassen](widget.md#protokolle):

```ts
const { state } = await yuva.sendTranscript(conversationId, "ada@example.com");
```

Ohne Adresse geht sie an die bestätigte des Kontakts. `sent`: Sie ist unterwegs. `confirm_email`: Sie geht hinaus, sobald der
Besucher den Bestätigungslink öffnet; rufen Sie `refresh()` auf und lesen Sie `email_confirmation` des Kontakts, um zu sehen,
[ob ein Link hinausging](#name-und-e-mail-adresse-des-besuchers). Fehler kommen als `ApiError`: `409 no_contact_address`
(fragen Sie nach einer Adresse), `409 suppressed` (E-Mails an die bestätigte Adresse kamen zurück oder wurden als Spam
gemeldet), `409 transcript_empty`, `409 no_email_channel`, `403 forbidden` (Protokolle sind aus) oder `429 rate_limited`
(3 am Tag pro Unterhaltung, 5 pro Kontakt).

Teilt ein Mitglied eine Unterhaltung, wandert ein Teil ihrer Nachrichten in eine neue. Die neue kommt als
`conversation.created`, und der `conversation.updated`-Frame der ursprünglichen trägt ein neues `split_at`. Weicht es von dem
`split_at` ab, das Sie kennen, laden Sie die Unterhaltung und ihre Nachrichten neu: Die verschobenen sind nicht mehr darin.
`useConversations()`, `useMessages()` und das Widget tun das selbst.

### Auf eine proaktive Nachricht antworten

`chat.proactive_messages` in den Einstellungen des Posteingangs (`GET /client/v1/channels/{key}`, die Sitzung und der
Frame `inbox.updated`) listet die [proaktiven Nachrichten](widget.md#proaktive-nachrichten), die jetzt angeboten werden,
in der Reihenfolge des Teams:

```json
[{"id": "018f…", "revision": 2, "url_patterns": ["/pricing"], "delay_seconds": 20, "text": "Fragen zu einem Tarif?"}]
```

Nur aktivierte sind enthalten, mit dem Text in der Sprache der Anfrage, und solche nur für die Geschäftszeiten, solange der
Posteingang geöffnet ist. Gibt es keine, fehlt das Feld, ebenso bei `app`-Kanälen. Wann eine erscheint, entscheidet Ihre
Seite: Vergleichen Sie die Muster mit dem Pfad der Seite und merken Sie sich mit `id` und `revision`, was ein Besucher
geschlossen hat. Beginn und Ende der Geschäftszeiten senden kein `inbox.updated`.

Antwortet der Besucher, senden Sie die ID mit der neuen Konversation (JSON oder Multipart):

```json
{"body": "Gibt es einen Rabatt für Schulen?", "proactive_message_id": "018f…"}
```

Mit dem Client:

```ts
await yuva.startConversation({ body: "Gibt es einen Rabatt für Schulen?", proactive_message_id: "018f…" });
```

Die Konversation beginnt dann mit dem beantworteten Text als `system`-Nachricht (`direction: "out"`), gefolgt von der des
Besuchers; `message.created` wird für beide gesendet. Der Text wird nicht per E-Mail verschickt und zählt nicht als Antwort.
Mitglieder lesen `proactive_message_id` an der Konversation, bis die proaktive Nachricht gelöscht wird; der Text bleibt. Eine
ID, die keine aktivierte Nachricht des Kanals der Sitzung nennt, wird verworfen, und die Konversation beginnt ohne sie.

Außerhalb eines Browsers verwenden Sie den Schlüssel eines `app`-Kanals; `chat`-Kanäle akzeptieren
nur ihre erlaubten Origins. React-Hooks liegen in `useyuva/react`; alle Optionen stehen in der
[SDK-README](../../sdk/js/README.md).

## Die Nachricht eines Kunden senden

Ein Schlüssel sendet, was ein Kunde geschrieben hat, mit `direction: "in"` an
`POST /v1/conversations/{id}/messages`. Was mit einer geschlossenen, ausstehenden oder zurückgestellten
Unterhaltung geschieht, bestimmt `reopen`:

| `reopen` | Wirkung |
| --- | --- |
| `true` | Die Unterhaltung wird wieder geöffnet, wie bei einer Nachricht per Chat oder E-Mail: Regeln, Zuweisung und SLA-Ziele folgen. |
| `false` | Die Nachricht bleibt als Verlauf erhalten. Der Status bleibt, und der KI-Agent beantwortet sie nie. |
| nicht gesendet | Der Status bleibt. Nur in einem Kanal, in dem der KI-Agent selbst antwortet (Modus `automatic`), wird sie wieder geöffnet. |

Senden Sie `false`, wenn Sie alte Nachrichten nach Yuva kopieren.

## Ein Bot, der Antworten entwirft

Der [KI-Agent](ai-agent.md) ist etwas anderes: Er ist Teil von Yuva, antwortet mit Ihrem Claude- oder OpenAI-Schlüssel
aus Ihrem Wissen und wird je Kanal eingeschaltet, unabhängig von [Bots may send](#bots-may-send). Ein eigener Bot, unten,
ist Ihr Code; ob er nur entwirft, entscheidet [Bots may send](#bots-may-send).

1. Legen Sie einen [Webhook](webhooks.md) für `message.created` an, der auf Ihren Bot zeigt.
2. [Verifizieren Sie die Signatur](webhooks.md#die-signatur-verifizieren) und reagieren Sie nur auf
   `data.message` mit `direction: "in"` und `kind: "message"`.
3. Senden Sie die Antwort als Entwurf. Ein `Idempotency-Key` aus der eingehenden Nachricht
   verhindert, dass ein wiederholter Webhook einen zweiten Entwurf anlegt:

```sh
curl -X POST https://support.example.com/v1/conversations/$CONVERSATION/messages \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: draft-bot:$INCOMING_MESSAGE_ID" \
  -d '{"kind": "message", "direction": "out", "draft": true, "body": "Thanks, we are on it."}'
```

Ein Mitglied sieht den Entwurf mit dem Namen des Bots und sendet, bearbeitet oder verwirft ihn.
Siehe [`examples/draft-bot`](../../examples/draft-bot).

### Bots may send

Die Workspace-Einstellung **Bots may send** (Settings → API keys) ist standardmäßig aus: Eine
ausgehende Nachricht eines Schlüssels muss dann ein Entwurf sein (sonst `403 bot_sending_disabled`).
Ist sie an, antwortet ein Schlüssel mit `messages:write` direkt und sendet mit `drafts:send` auch
Entwürfe. Ändern kann sie nur ein im Panel angemeldeter Inhaber oder Admin (`bots_may_send` bei
`PATCH /v1/workspace`), nie ein Schlüssel.

Die Einstellung gilt für jeden Assistenten, nicht nur für Schlüssel: Das Token einer verbundenen App (eines
[OAuth](mcp.md#oauth)-Clients) liefert als Entwurf, solange sie aus ist, egal für welche Ressource das Token
ausgestellt wurde. Nur [Mitglieds-Apps](#mitglieds-apps) senden als das Mitglied, was auch immer sie sagt.

[Automatisierungsregeln](automation.md) antworten Kunden mit einer Textvorlage. Eine Textvorlage hat `saved_by`: wer
ihren Text zuletzt gesetzt hat. Solange **Bots may send** aus ist, sendet eine Regel sie nur, wenn ein Inhaber oder
Admin sie gespeichert hat.

## Teams

Ein Team ist eine benannte Gruppe von Mitgliedern, der Posteingänge zugewiesen werden. Ein Mitglied
erreicht einen Posteingang über die eigene Freigabe, über jedes Team, dem es angehört, oder über beides:
Der Zugriff ist die Vereinigung. Eine Freigabe zu entfernen ändert also nichts, solange eine andere den
Posteingang weiter gibt. Eine Unterhaltung kann einem Team ebenso zugewiesen werden wie einem Mitglied.

```sh
curl -X POST https://support.example.com/v1/teams \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"name": "Billing", "description": "Invoices and refunds"}'
curl -X PUT https://support.example.com/v1/teams/$TEAM/inboxes/$INBOX -H "Authorization: Bearer $YUVA_API_KEY"
curl -X PUT https://support.example.com/v1/teams/$TEAM/members/$MEMBER -H "Authorization: Bearer $YUVA_API_KEY"
```

| Aufruf | Bewirkt |
|---|---|
| `GET /v1/teams` | Listet die Teams nach Namen: `{"items": [...]}`. |
| `POST /v1/teams` | Legt eines an (`name` 1 bis 64 Zeichen und eindeutig: `409 team_taken`; optional `description`, bis 500). `201`. |
| `GET`, `PATCH`, `DELETE /v1/teams/{teamId}` | Liest ein Team, benennt es um oder beschreibt es neu (`PATCH` braucht mindestens ein Feld) oder löscht es. |
| `PUT`, `DELETE /v1/teams/{teamId}/members/{memberId}` | Fügt ein Mitglied hinzu oder entfernt es. `204`; Wiederholen ändert nichts. |
| `PUT`, `DELETE /v1/teams/{teamId}/inboxes/{inboxId}` | Gibt einen Posteingang frei oder entzieht ihn. `204`; Wiederholen ändert nichts. |
| `GET /v1/inboxes/{inboxId}/members` | Wer Zugriff auf einen Posteingang hat. Jedes Mitglied hat `via` (`direct`, oder `team`, wenn nur Teams den Zugriff geben) und `team_ids`, die Teams, die den Posteingang geben. |

Ein Team und ein Posteingang können Unterhaltungen auch selbst verteilen: siehe [Automatische Zuweisung](assignment.md).

Ein Team hat `id`, `name`, `description`, `member_ids`, `inbox_ids` (beide in der Reihenfolge des
Hinzufügens), `created_at` und `updated_at`. Höchstens 500 Mitglieder und 100 Posteingänge pro Team
(`403 team_limit`); ein unbekanntes Team, Mitglied oder ein unbekannter Posteingang ergibt `404`.

Lesen braucht `inboxes:read`; Schreiben braucht `inboxes:manage` und einen Inhaber, Admin oder einen
Schlüssel ohne Posteingangs-Beschränkung (Agents erhalten `403 forbidden`). Inhaber, Admins und
unbeschränkte Schlüssel sehen jedes Team; ein Agent sieht die Teams, in denen er Mitglied ist, und die
Teams mit Zugriff auf einen Posteingang, den er sieht; ein auf Posteingänge beschränkter Schlüssel sieht
die Teams mit Zugriff auf einen dieser Posteingänge. Ein Team, das Sie nicht sehen, ist `404`, und die
`inbox_ids`, die Sie erhalten, nennen nur die Posteingänge, die Sie sehen.

Die direkte Freigabe eines Mitglieds zu entziehen (`DELETE /v1/inboxes/{inboxId}/members/{memberId}`)
nimmt nicht, was ein Team ihm gibt; nehmen Sie stattdessen das Mitglied aus dem Team oder entziehen Sie
dem Team den Posteingang.

### Einem Team zuweisen

`PATCH /v1/conversations/{conversationId}` nimmt neben `assignee_id` auch `team_id` (eine Team-ID, oder
`null`, um es zu entfernen). Das Team muss den Posteingang der Unterhaltung haben, sonst antwortet der
Aufruf mit `422 team_access`; ebenso bei einem Team, das während des Aufrufs gelöscht oder dem der Zugriff
entzogen wird. Beim Verschieben mit `POST /v1/conversations/{conversationId}/move` behält die Unterhaltung
ihr Team nur, wenn das Team den Ziel-Posteingang hat. Ein Team zu löschen oder ihm einen Posteingang zu
entziehen, leert `team_id` der betroffenen Unterhaltungen, jeweils mit einem `conversation.updated`. Die
Unterhaltung trägt `team_id`, wenn sie eines hat; das ist ein eigenes Feld, und `assignee=unassigned`
bedeutet weiterhin „kein Mitglied“, egal welches Team. Auch
`POST /v1/conversations/bulk` nimmt `team_id` sowie `priority`: Eine Unterhaltung, deren Posteingang das Team
nicht hat, steht mit `team_access` in `failed`. `POST /v1/conversations` nimmt kein Team.

| Listenfilter | Zeigt |
|---|---|
| `GET /v1/conversations?team_id=<id>` | Unterhaltungen, die diesem Team zugewiesen sind. |
| `GET /v1/conversations?team=mine` | Unterhaltungen, die einem Team des aufrufenden Mitglieds zugewiesen sind. Nur Mitglieds-Sitzungen; ein Schlüssel erhält `400`. |

`GET /v1/conversations/counts` hat `teams` (offene Unterhaltungen ohne Spam, pro Team-ID) und
`mine_teams` (offene Unterhaltungen, die einem Team des Aufrufers zugewiesen sind; `0` für Schlüssel).

### Team-Kürzel

Ein Team kann ein `handle` haben: 2 bis 32 Zeichen aus Kleinbuchstaben, Ziffern, `_` und `-` (beginnend mit Buchstabe oder Ziffer),
etwa `billing`. Der Editor macht aus `@billing` Erwähnungen der Teammitglieder, die den Posteingang der Unterhaltung sehen können;
der Server liest das `@` selbst nicht. Setzen Sie es mit `handle` bei `POST /v1/teams` oder `PATCH /v1/teams/{teamId}` (`null`
entfernt es). Großbuchstaben werden klein, ein Kürzel, das ein anderes Team hat (ohne Beachtung der Schreibweise), liefert
`409 handle_taken`, alles andere außerhalb des Musters `400`. Teams tragen `handle`, und das MCP-Werkzeug `list_teams` zeigt es.

### Ereignisse

- `team.created`, `team.updated` und `team.deleted` gehen an den [Event-Feed und Realtime](#event-feed-und-realtime)
  und an [Webhooks](webhooks.md#ereignisse). `team.updated` folgt auf jede Umbenennung, neue Beschreibung
  und jede Änderung bei Mitgliedern oder Posteingängen; aus dem Team entfernte Mitglieder stehen in
  `removed_member_ids`. Sie brauchen `inboxes:read` und erreichen Aufrufer, die jeden Posteingang sehen,
  die Mitglieder des Teams und Aufrufer, die einen seiner Posteingänge sehen.
- `inbox_access.changed` wird einmal pro Mitglied und Posteingang gesendet, dessen Zugriff sich geändert
  hat, ob durch eine direkte Freigabe, ein Team oder dessen Entfernung. Eine Änderung, die den Zugriff
  lässt, wie er war, sendet keines.
- Die Zuweisung an ein Team zeigt sich in `conversation.updated`, dessen Payload `team_id` trägt.
- Das [Audit-Log](operations.md#audit-log) erfasst `team.created`, `team.deleted`, `team.member_added`,
  `team.member_removed`, `team.inbox_access_granted` und `team.inbox_access_revoked`.

[MCP](mcp.md)-Assistenten nutzen `list_teams`, `assign` mit `team_id` oder `remove_team` und
`search_conversations` mit `team_id`.

## Automatisierungsregeln

Auslöser, Bedingungen, Aktionen und ein Protokoll jedes Laufs: [Automatisierungsregeln](automation.md). Verwalten Sie sie
mit `/v1/automation-rules` (`automations:read` zum Lesen, `automations:manage` zum Schreiben).

## SLA-Richtlinien

Antwortzeit-Ziele mit Geschäftszeiten, Warnungen und Verstößen: [SLA-Richtlinien](sla.md). Verwalten Sie sie
mit `GET`, `POST /v1/sla-policies`, `GET`, `PATCH`, `DELETE /v1/sla-policies/{slaPolicyId}` und
`PUT /v1/sla-policies/order` (`inboxes:read` zum Lesen, `inboxes:manage` zum Schreiben; Inhaber, Admins und
nicht auf Posteingänge beschränkte Schlüssel). Unterhaltungen tragen `sla`, die Liste nimmt `sort=sla_due`
und `sla_state`, und `conversation.sla_warning` und `conversation.sla_breached` erreichen Event-Feed und
Webhooks.

## Zähler, Ziel-Verfehlungen und Sammelverschiebung

Jede Unterhaltung in `GET /v1/conversations` trägt `message_count`: ihre Nachrichten, geschwärzte (redacted) mitgezählt,
Notizen, Zeitleistenereignisse, Weiterleitungen und Entwürfe nicht. Um Unterhaltungen zu listen, die ein
[SLA](sla.md#8-den-status-lesen)-Ziel verfehlt haben, geben Sie `sla_breached_after` und `sla_breached_before` (Zeitangaben) an,
und `sla_policy_id` für eine Richtlinie. Jeder der drei verlangt eine Verletzung, und alles, was Sie angeben, muss für
dieselbe Verletzung gelten: ein Ziel, das in diesem Bereich unter dieser Richtlinie verfehlt wurde. Ein `after`, das
nicht vor `before` liegt, liefert `400 validation_failed`, eine nicht vorhandene Richtlinie passt auf nichts.
[Gespeicherte Ansichten](#gespeicherte-ansichten) nehmen diese Filter ebenfalls.

`POST /v1/conversations/bulk` verschiebt außerdem bis zu 100 Unterhaltungen in einen anderen Posteingang: Senden Sie
`inbox_id` allein, wie es das Verschieben einer Unterhaltung täte. Ein Posteingang, den Sie nicht sehen, liefert `400`
für die ganze Anfrage. Eine Unterhaltung, die nicht verschoben werden kann, steht mit dem Code des Verschiebens in
`failed`: `not_found`, `no_email_channel` (eine E-Mail-Unterhaltung in einen Posteingang ohne E-Mail-Kanal),
`purpose_mismatch` (eine Chat-, App- oder API-Unterhaltung in einen Mail-Posteingang), `forbidden` (aus dem
persönlichen Postfach eines anderen Mitglieds) oder `validation_failed` (schon dort); die übrigen werden verschoben.
Das Verschieben in ein persönliches Postfach, das Sie per [Delegation](team-mail.md#zugriff-übertragen) nur lesen, liefert `403`
für die ganze Anfrage.

## Unterhaltungen zusammenführen

Hat ein Kunde zweimal zum selben Thema geschrieben, führen Sie die Kopien zu einer zusammen. `POST
/v1/conversations/{conversationId}/merge` nimmt `source_ids` (1 bis 10 Unterhaltungen) und verschiebt alles daraus
in die Unterhaltung im Pfad, das Ziel, und löscht sie dann. Nachrichten, Notizen, Anhänge, Labels, Teilnehmer,
SLA-Ergebnisse, Verknüpfungen zu Vorfällen, Ideen und Issues sowie Benachrichtigungen wandern mit; Leseposition,
Sterne und Pins der Quellen nicht. Das Ziel wird geöffnet, wenn eine Quelle offen ist, übernimmt die Zuweisung der
letzten Quelle mit Zuweisung, falls es keine hat, und sein SLA wird aus allen Nachrichten neu berechnet. Seine Zeitleiste
zeigt ein `merged`-Ereignis mit der Zahl der zusammengeführten Unterhaltungen, nie deren Betreff.

Jede Unterhaltung muss eine sein, die Sie sehen (sonst `404`, auch bei Unterhaltungen anderer Workspaces), im selben
Posteingang (`409 inbox_mismatch`: erst verschieben), vom selben Kontakt (`409 contact_mismatch`) und im selben Kanal
(`409 channel_mismatch`); keine darf im Papierkorb, Spam oder eine ungesendete neue Mail eines Mitglieds sein
(`409 not_mergeable`). Das Ziel unter den Quellen liefert `400 validation_failed`. Agents führen in Posteingängen
zusammen, in die sie schreiben dürfen; in einem persönlichen Postfach nur sein Owner (`403 forbidden`). Es braucht
`conversations:write`, und das Wiederholen eines abgeschlossenen Zusammenführens liefert `200` und ändert nichts.

Die ID jeder zusammengeführten Unterhaltung funktioniert weiter. `GET /v1/conversations/{id}` liefert `404` mit
`merged_into_id`, wenn Sie das Ziel sehen; Aufrufe eines Kontakts darauf und eine Besuchernachricht im Widget landen im
Ziel, und eine E-Mail-Antwort auf eine ihrer Nachrichten wird dem Ziel zugeordnet. Webhooks und Echtzeit senden
`conversation.deleted` mit `merged_into_id` für jede Quelle und `conversation.updated` für das Ziel. Das
[Audit-Log](operations.md#audit-log) erfasst `conversation.merged`.

## Gespeicherte Ansichten

Eine gespeicherte Ansicht ist ein benannter Satz von Filtern der Unterhaltungsliste. Persönliche Ansichten gehören einem
Mitglied; Workspace-Ansichten sind für alle freigegeben, Team-Ansichten für ein Team.

```sh
curl -X POST https://support.example.com/v1/views \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"visibility": "workspace", "name": "Open Pro refunds",
       "filters": {"status": "open,pending", "q": "refund -spam", "field.plan": "pro"}}'
```

| Aufruf | Wirkung |
|---|---|
| `GET /v1/views` | Ihre persönlichen Ansichten, die des Workspace und die Ihrer Teams, jeweils nach `position` und Name: `{"items": [...]}`. Mit `?team_id=` nur die Ansichten dieses Teams, für seine Mitglieder, Inhaber, Admins und nicht auf Posteingänge beschränkte Schlüssel (andere erhalten `404`). |
| `POST /v1/views` | Speichert eine Ansicht: `visibility` (`personal`, `workspace` oder `team`), `name`, `filters`, `team_id` für eine Team-Ansicht, optional `position`. `201`. |
| `GET`, `PATCH`, `DELETE /v1/views/{viewId}` | Liest, ändert oder löscht eine Ansicht. `PATCH` nimmt `name`, `filters` (ersetzt den ganzen Satz) und `position`; Sichtbarkeit und Team ändern sich nicht. |
| `PUT /v1/views/order` | `{"ids": [...]}`, 1 bis 50 Ansichten: Jede erhält ihren Index als Position. Jede Ansicht muss für Sie sichtbar (`404`) und änderbar (`403`) sein; sonst bewegt sich nichts. `204`. |

Eine Ansicht hat `id`, `visibility`, `owner_member_id` (nur persönlich), `team_id` (nur Team), `name`, `filters`,
`position`, `count`, `count_capped`, `count_unavailable`, `created_at` und `updated_at`.

### Filter

Eine Ansicht hält Unterhaltungsfilter oder, mit `object: "contact"`, [Kontaktfilter](contacts.md#4-gespeicherte-kontaktansichten).

`filters` ist ein Objekt aus den Abfrageparametern von `GET /v1/conversations` und ihren Werten als Zeichenketten,
etwa `status`, `label_id`, `assignee`, `team`, `q` und `field.<key>`. `cursor` und `limit` sind keine Filter. Ein Filter
wird wie in der Liste geprüft, für die Person, die speichert: ein unbekannter Name, ein Wert, den die Liste ablehnt,
oder ein nicht vorhandenes Label oder Team ergibt `400 validation_failed` mit `field` für den Parameter. Eine Ansicht
hat höchstens 30 Filter mit je 2000 Zeichen. `assignee=me`, `team=mine` und `pinned` werden für die Person aufgelöst,
die die Ansicht liest.

### Zähler

Jede Ansicht trägt `count`: ihre offenen Unterhaltungen unter ihren Filtern, gezählt mit dem eigenen
Posteingangszugriff der lesenden Person; eine geteilte Ansicht zählt also nie, was die Person nicht sehen darf. Ein
Statusfilter ohne `open` zählt 0.

| Feld | Bedeutung |
|---|---|
| `count` | Höchstens 1000. Fehlt, wenn die Filter für die lesende Person nicht gelten (ein Posteingang, den sie nicht sieht, `assignee=me` bei einem API-Schlüssel) und wenn das Zählen fehlschlug. |
| `count_capped` | `true`, wenn mehr als 1000 passen. |
| `count_unavailable` | `true`, wenn das Zählen länger als eine Sekunde dauerte. |

### Wer was darf

| Wer | Darf |
|---|---|
| Jedes angemeldete Mitglied | Die eigenen persönlichen Ansichten verwalten und die Workspace-Ansichten sowie die der eigenen Teams lesen. |
| Inhaber und Admins | Zusätzlich Workspace- und Team-Ansichten verwalten. Agents erhalten `403 forbidden`. |
| Verbundene Apps (OAuth) | Persönliche Ansichten mit `views:write`; Workspace- und Team-Ansichten für Inhaber und Admins mit `views:write`. |
| API-Schlüssel | Workspace-Ansichten und, ohne Posteingangsbeschränkung, Team-Ansichten mit `views:write`. Persönliche Ansichten: `403 member_session_required`. |

Teammitglieder sehen die Ansichten ihres Teams, ändern sie aber nicht. Die persönliche Ansicht eines anderen Mitglieds
ergibt `404`. Ein Schlüssel nur mit `views:write` erhält bei jedem Ansichten-Endpunkt `403 insufficient_scope`: Fügen Sie
`conversations:read` hinzu.

Ein Mitglied hat höchstens 50 persönliche Ansichten, der Workspace 50 Workspace-Ansichten und jedes Team 50
Team-Ansichten (`403 view_limit`).

### Wenn etwas gelöscht wird

Das Löschen eines Labels, eines Teams oder eines benutzerdefinierten Felds entfernt `label_id`, `team_id` oder
`field.<key>` aus jeder Ansicht, die es nutzte; der Rest der Ansicht bleibt. Umbenennen ändert nichts. Das Löschen eines
Teams löscht seine Team-Ansichten, das Entfernen eines Mitglieds dessen persönliche Ansichten. Eine Ansicht mit einem
gelöschten Posteingang, Kontakt oder einer gelöschten Idee bleibt bestehen und zählt 0 oder hat kein `count`.

## Benutzerdefinierte Felder

Typisierte Werte an Unterhaltungen und Kontakten, Filter in der Liste und eine Regel, die das Schließen ohne Wert verhindert: siehe [Benutzerdefinierte Felder](custom-fields.md). Zum Definieren braucht der Schlüssel `fields:manage`.

## Textvorlagen, Labels und Posteingänge

Eine Textvorlage ist ein gespeicherter Text mit einem `shortcut`, den Mitglieder beim Schreiben einfügen.
`GET /v1/canned-replies` listet sie (`?inbox_id=` behält die in einem Posteingang angebotenen); `POST`, `PATCH` und
`DELETE` verwalten sie (Scope `canned_replies:write`).

- **Posteingänge.** `inbox_ids` bietet eine Vorlage, ein [Makro](#makros) oder ein [Eigenfeld](custom-fields.md#6-ein-feld-auf-einige-posteingänge-beschränken)
  nur in einigen Posteingängen an, bis zu 100; `[]` heißt jeder Posteingang. Jede ID muss ein Posteingang sein, den Sie
  sehen (`400 validation_failed`). Ein auf einige Posteingänge beschränkter Schlüssel oder Agent sieht ein nur
  anderswo angebotenes Element nicht, und was er speichert, behält die IDs, die er nicht sieht. Das Löschen eines
  Posteingangs nimmt seine ID aus jedem Element und löscht die Elemente, die nur dort angeboten wurden.
- **Variablen.** Der Text einer Vorlage oder eines Makros darf `{{contact.name}}`, `{{contact.first_name}}`,
  `{{member.name}}`, `{{member.first_name}}` und `{{inbox.name}}` enthalten; `GET /v1/canned-replies/variables` listet sie
  (`conversations:read`). Der Editor füllt sie, wenn ein Mitglied den Text einfügt. Jedes andere `{{...}}` oder ein
  einzelnes `{{` oder `}}` liefert `400 validation_failed`. Eine Vorlage trägt `variables`: die Schlüssel, die sie nutzt.
- **Labels und Posteingänge** haben eine `description` (Labels bis 500, Posteingänge bis 1000 Zeichen); ein Posteingang
  hat außerdem `languages`, die BCP-47-Tags, in denen das Team antwortet (bis 20), und `channel_counts`, wie viele
  E-Mail-, Chat-, App- und API-Kanäle er hat.

## Makros

Ein Makro ist eine gespeicherte Antwort plus Aktionen: Labels zum Hinzufügen oder Entfernen, ein
Zuständiger, ein Status, eine Zurückstellung oder eine Priorität. Wer eine Nachricht mit einem Makro
sendet, schreibt die Nachricht und wendet die Aktionen in einem Schritt an. Ein Makro ist `personal`
(nur Ihres) oder `shared` (für den ganzen Workspace).

```sh
curl -X POST https://support.example.com/v1/macros \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"visibility": "shared", "name": "Refund done", "shortcut": "refund-done",
       "body": "Your refund is on its way.",
       "actions": {"add_labels": ["'$LABEL'"], "status": "closed"}}'

curl -X POST https://support.example.com/v1/conversations/$CONVERSATION/messages \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"kind": "message", "direction": "out", "body": "Your refund is on its way.", "macro_id": "'$MACRO'"}'
```

| Aufruf | Bewirkt |
|---|---|
| `GET /v1/macros` | Zuerst Ihre persönlichen Makros, dann die geteilten, jeweils nach `position` und Namen: `{"items": [...]}`. Ein Schlüssel sieht nur die geteilten. |
| `POST /v1/macros` | Legt eines an: `visibility`, `name`, `shortcut` und einen `body`, `actions` oder beides; optional `position` (0 bis 10000). `201`. |
| `GET`, `PATCH`, `DELETE /v1/macros/{macroId}` | Liest, ändert oder löscht ein Makro. `PATCH` nimmt `name`, `shortcut`, `body` (`null` entfernt den Text), `actions` (ersetzt die ganze Menge) und `position`; die Sichtbarkeit lässt sich nicht ändern. |

Ein Makro hat `id`, `visibility`, `owner_member_id` (nur persönlich), `name`, `shortcut`, `body`, `actions`,
`position`, `created_at` und `updated_at`. `actions` kann enthalten:

| Aktion | Wirkung |
|---|---|
| `add_labels`, `remove_labels` | Label-IDs, je bis zu 50; ein Label darf nicht in beiden stehen. Ein gelöschtes Label fällt aus dem Makro. |
| `assignee_id` | Ein zuzuweisendes Mitglied; `null` hebt die Zuweisung auf. Ein entferntes Mitglied fällt aus dem Makro. |
| `status` | `open`, `pending`, `snoozed` oder `closed`. `snoozed` braucht `snooze_minutes`. |
| `snooze_minutes` | 1 bis 525600; stellt ab dem Moment des Sendens zurück und bedeutet `status: snoozed`. |
| `priority` | Die Priorität der Unterhaltung. |

Ein Kürzel ist unter den geteilten Makros und unter den persönlichen jedes Mitglieds eindeutig
(`409 shortcut_taken`); es darf dem Kürzel eines Textbausteins gleichen. Unbekannte Labels, ein
Zuständiger, der kein Mitglied ist, dasselbe Label zum Hinzufügen und Entfernen, `snoozed` ohne
`snooze_minutes` oder ein Makro ohne Text und ohne Aktionen ergeben `400 validation_failed`.

| Wer | Darf |
|---|---|
| Jedes angemeldete Mitglied | Eigene persönliche Makros lesen, anlegen, ändern und löschen und die geteilten lesen. |
| Inhaber und Admins | Zusätzlich geteilte Makros anlegen, ändern und löschen. Agents erhalten `403 forbidden`. |
| Verbundene Apps (OAuth) | Persönliche Makros mit `conversations:write`; geteilte mit `canned_replies:write`. |
| API-Keys | Geteilte mit `conversations:read` lesen; mit `canned_replies:write` verwalten (ohne: `403 insufficient_scope`). Persönliche Makros: `403 member_session_required`. |

Das persönliche Makro eines anderen Mitglieds und ein Makro eines anderen Workspace ergeben `404`.

### Mit einem Makro senden

`POST /v1/conversations/{conversationId}/messages` nimmt zwei optionale Felder (in einer Multipart-Anfrage
ist `then` ein JSON-String):

| Feld | Bedeutung |
|---|---|
| `macro_id` | Wendet die Aktionen dieses Makros mit der Nachricht an. Geteilte Makros funktionieren für Schlüssel. |
| `then` | Ein `ConversationUpdate`, das nach dem Makro feldweise angewendet wird: `then.status` ersetzt Status und Zurückstellung des Makros, `then.labels` ersetzt die Labels (die Hinzufügungen und Entfernungen des Makros eingeschlossen). |

Nachricht und Änderungen sind eine Transaktion. Wird die Nachricht abgelehnt (ungültige Erwähnung,
Zustellung abgelehnt), wird nichts angewendet; wird eine Aktion abgelehnt (ein Zuständiger in `then` ohne
Zugriff auf den Posteingang, eine Zurückstellung in der Vergangenheit), wird auch die Nachricht nicht
geschrieben. Ausnahme ist der Zuständige des Makros selbst: Wurde dieses Mitglied entfernt oder hat es den
Zugriff auf den Posteingang verloren, gehen die Antwort und die übrigen Aktionen durch, und der Zuständige
wird übersprungen. Beide Felder brauchen für Schlüssel und Tokens `conversations:write`, werden bei einem
Entwurf abgelehnt (`400 validation_failed`) und nicht erneut angewendet, wenn eine wiederholte `client_id`
die gespeicherte Nachricht zurückgibt. Eine Zurückstellung zählt ab der Serverzeit des Sendens.

Die Timeline der Unterhaltung erhält direkt nach der Nachricht ein `macro_applied`-Ereignis mit `macro`
(`id`, `name`) und, wenn der Zuständige übersprungen wurde, `skipped: ["assignee"]`, danach die üblichen
Ereignisse `assigned`, `status_changed` und `labels_changed`. Prioritätsänderungen haben kein
Timeline-Ereignis.

### Ein Makro in der Vorschau

`POST /v1/macros/{macroId}/preview` mit einer `conversation_id` zeigt, was das Anwenden des Makros täte, und schreibt
nichts: `body` mit den Variablen für den Kontakt dieser Unterhaltung, `changes` (das Update, das es senden würde, mit
`labels` als gesamter resultierender Menge) und `skipped` (Aktionen, die es auslassen würde, etwa eine zugewiesene Person
ohne Zugriff auf den Posteingang). Ein Schlüssel oder eine App erhält den Namen des Posteingangs für das Mitglied. Es
braucht `conversations:read`; ein Makro oder eine Unterhaltung, die Sie nicht sehen, liefert `404`. Ein Makro, das nur in
anderen Posteingängen angeboten wird (`inbox_ids`), liefert hier und beim Senden damit `409 macro_inbox`.

[MCP](mcp.md)-Assistenten lesen Makros mit `list_macros`; Tools wenden sie nie an. Nutzen Sie den `body`
eines Makros mit `draft_reply`.

## Referenz

### Scopes

Ein Aufruf ohne den nötigen Scope antwortet mit `403 insufficient_scope`.

| Scope | Erlaubt |
|---|---|
| `conversations:read` | Unterhaltungen, Nachrichten, Anhänge, Labels, Textbausteine, den Event-Feed und Realtime |
| `conversations:write` | Status, Zuständige, Zurückstellen, Priorität, Labels; Unterhaltungen verschieben und gesammelt ändern |
| `conversations:delete` | Unterhaltungen in den Papierkorb legen, wiederherstellen, den Papierkorb auflisten. In keinem anderen Scope enthalten: Nennen Sie ihn ausdrücklich. Nur für Schlüssel und verbundene Apps von Inhabern und Admins verfügbar. |
| `conversations:export` | `/v1/conversation-exports`: Unterhaltungen mit ihren Nachrichten als ZIP mit JSON oder CSV exportieren, die Exporte auflisten, herunterladen und löschen. In keinem anderen Scope enthalten: Nennen Sie ihn ausdrücklich. Nur für Schlüssel und verbundene Apps von Inhabern und Admins verfügbar; ein auf Postfächer begrenzter Schlüssel exportiert nur diese. |
| `messages:write` | Nachrichten und Entwürfe: anlegen, bearbeiten, verwerfen |
| `messages:redact` | [Den Inhalt einer Nachricht entfernen](#eine-nachricht-entfernen). In keinem anderen Scope enthalten: Nennen Sie ihn ausdrücklich. |
| `drafts:send` | Einen Entwurf senden, zusammen mit `messages:write` |
| `notes:write` | Notizen |
| `contacts:read` | Kontakte, Suchen, Anwesenheit |
| `contacts:write` | Kontakte anlegen, ändern, löschen und zusammenführen |
| `inboxes:read` | Workspace, Mitglieder, Posteingänge, Kanäle |
| `inboxes:manage` | Posteingänge und Kanäle anlegen, ändern und löschen, Zugriff auf Posteingänge, Secrets |
| `labels:write` | Labels |
| `canned_replies:write` | Textbausteine |
| `webhooks:manage` | Webhooks, ihre Zustellungen und Versuche |
| `workspace:manage` | Workspace-Einstellungen und Nutzung |
| `migrations:manage` | [Ein Postfach zu Yuva umziehen](migrate.md): erkennen, anlegen, verbinden, scannen, starten, abschließen, importierten Verlauf entfernen. Nie für Agents oder auf Posteingänge beschränkte Keys. |
| `analytics:read` | [Analytics](analytics.md#api): Properties, Zahlen, Realtime, Health |
| `analytics:write` | [Serverseitige Events](analytics-server.md) senden (`POST /v1/analytics/properties/{propertyId}/events`). Nur API-Keys, OAuth-Clients nie angeboten. |
| `analytics:manage` | Properties anlegen, ändern und löschen, ihre Schlüssel erneuern, ihre Daten löschen. Nie für Agents oder auf Posteingänge beschränkte Keys. |
| `status:read` | [Statusseiten](status-pages.md): Seiten, Komponenten, Vorfälle, Benachrichtigungen, Monitore und ihre Prüfungen |
| `status:manage` | Statusseiten ändern, Zustände setzen, Vorfall-Updates senden, Monitore verwalten, Konversationen mit Vorfällen verknüpfen und ihnen antworten. Enthält `status:read` nicht. |
| `help:read` | [Hilfecenter](help-center.md): Center, Sammlungen, Artikel mit Entwürfen und Revisionen, Suche, Bericht |
| `help:write` | Sammlungen und Artikel anlegen und ändern, Entwürfe speichern, Bilder hochladen |
| `help:publish` | Hilfe-Artikel veröffentlichen, zurückziehen und veröffentlichte löschen; zusammen mit `inboxes:manage` auch die Texte schreiben, die der KI-Agent Kunden sagen darf. In keiner anderen Berechtigung enthalten: Nennen Sie sie ausdrücklich. |
| `roadmap:read` | [Roadmap-Boards](roadmap-board.md): Boards, Phasenverlauf, das Ergebnis einer Antwort an verknüpftes Feedback |
| `roadmap:write` | Boards anlegen, ändern und löschen, Feedback mit Ideen verknüpfen, an verknüpftes Feedback antworten. Ideen zu lesen und zu verknüpfen braucht zusätzlich `conversations:read`. |
| `roadmap:stage` | Die Phase einer Idee verschieben, was den Fortschritt ihres verknüpften Feedbacks setzt. In keinem anderen Scope enthalten: Nennen Sie ihn ausdrücklich. |
| `changelog:read` | [Neuigkeiten](whats-new.md): Changelogs, Einträge mit Entwürfen, Vorschau |
| `changelog:write` | Einträge und Übersetzungen schreiben, Bilder hochladen |
| `changelog:publish` | Changelogs anlegen, ändern und löschen; veröffentlichte Einträge veröffentlichen, planen, zurückziehen und löschen. In keinem anderen Scope enthalten: nennen Sie ihn ausdrücklich. |
| `audit:read` | `GET /v1/audit-log`, das [Audit-Log](operations.md#audit-log). In keinem anderen Scope enthalten: nennen Sie ihn. Nur ein Inhaber kann ihn einem Schlüssel geben, und ein auf Postfächer begrenzter Schlüssel kann ihn nicht halten. Er gilt nur, solange das Mitglied, das den Schlüssel erstellt hat, noch Inhaber ist. `yuva api-key create` lässt ihn weg, wenn Sie ihn nicht nennen. |
| `fields:manage` | Definitionen von [benutzerdefinierten Feldern](custom-fields.md) anlegen, ändern und löschen. Nur Inhaber und Admins; ein auf Posteingänge beschränkter Schlüssel kann es nicht besitzen. In keinem anderen Scope enthalten: nennen Sie ihn ausdrücklich. Werte schreiben braucht `conversations:write` oder `contacts:write`. |
| `views:write` | [Gespeicherte Ansichten](#gespeicherte-ansichten) speichern, ändern, sortieren und löschen. Jeder Ansichten-Endpunkt, auch zum Lesen, braucht zusätzlich `conversations:read`. |
| `automations:read` | [Automatisierungsregeln](automation.md) und ihre Protokolle lesen |
| `automations:manage` | Automatisierungsregeln anlegen, ändern, sortieren und löschen. Nur Inhaber und Admins; ein auf Posteingänge beschränkter Schlüssel kann es nicht besitzen. In keinem anderen Scope enthalten: nennen Sie ihn ausdrücklich. |
| `reports:read` | [Berichte](reports.md) und ihr CSV-Export über die Posteingänge, die der Aufrufer sehen kann |
| `integrations:read` | `GET /v1/issue-integrations` und eine einzelne Integration: die Verbindungen zu [GitHub und Linear](issue-trackers.md), nie ein Token. |
| `integrations:manage` | GitHub und Linear verbinden, ändern und trennen, ein neues Webhook-Geheimnis erzeugen. Ein auf Postfächer begrenzter Schlüssel kann ihn nicht halten. |
| `issues:write` | GitHub- und Linear-Issues an Feedback und Ideen erstellen, verknüpfen und lösen (`/v1/conversations/{id}/issues`, `/v1/discussions/{id}/issues`), zusammen mit `conversations:read`. |
| `feedback:write` | `POST /v1/feedback` |

### OAuth-Clients

| Regel | Detail |
|---|---|
| Ressource | Ein Client, der keine Mitglieds-App ist, darf nur `resource=<YUVA_PUBLIC_URL>/mcp` anfordern. Wird `<YUVA_PUBLIC_URL>`, die ganze API, angefordert, wird das bei der Weiterleitung mit `error=invalid_target` abgelehnt; der Server fällt nicht auf `/mcp` zurück. |
| Frühere Freigaben | Eine Freigabe für `<YUVA_PUBLIC_URL>`, die ein solcher Client vor 0.1.0 erhielt, behält den `/v1`-Zugriff, liefert aber wie jeder Assistent als Entwurf, solange **Bots may send** nicht an ist. |
| `redirect_uri` | Trug die Autorisierungsanfrage eine mit, muss die Token-Anfrage sie exakt wiederholen, sonst `400 invalid_grant`. |
| Präsenz | Ein Mitglied zählt (für die automatische Zuweisung und die Präsenz) nur über die eigene Sitzung oder eine Mitglieds-App als online, nie über einen API-Schlüssel oder einen Assistenten. |

### Mitglieds-Apps

Eine Mitglieds-App meldet sich als Mitglied an und handelt als dieses: mit seiner Rolle und seinen Posteingängen,
und nichts, was sie schreibt, trägt `via`. Yuvas eigene iOS- und Android-Apps sind eingebaute
Mitglieds-Apps; anmelden können sie sich, solange der Operator nicht
[`YUVA_MEMBER_APPS=off`](configuration.md#server) setzt. Weitere kann der
Operator in [`YUVA_OAUTH_FIRST_PARTY_CLIENTS`](configuration.md#server) listen.

| Regel | Detail |
|---|---|
| Können sich die Apps anmelden? | `GET /v1/version` enthält `member_apps` (`api`, die Vertragsversion, und `push`), solange die Apps an sind und das Panel ausgeliefert wird. |
| Eingebaute Clients | `yuva_client_ios` und `yuva_client_android`, Weiterleitung `yuva://oauth/callback`. Was auch immer `scope` anfordert, sie bekommen `conversations:read`, `conversations:write`, `messages:write`, `messages:redact`, `drafts:send`, `notes:write`, `contacts:read`, `contacts:write` und `inboxes:read`. Mit weniger funktionieren sie nicht: Eine Zustimmung, die einen auslässt, wird mit `400 validation_failed` abgelehnt. Ein gelisteter Client bekommt die angeforderten Scopes, die die Rolle des Mitglieds erlaubt; die Zustimmungsseite bietet keine Auswahl. |
| `GET /oauth/authorize` | Nimmt auch `device_name` (1 bis 100 Zeichen, auf der Zustimmungsseite gezeigt) und `workspace_id` (dort vorausgewählt; ignoriert, wenn die Person kein Mitglied ist). |
| Keine Grenzen | Eine Zustimmung mit `drafts_only` oder `inbox_ids` wird mit `400 validation_failed` abgelehnt. |
| Token-Antwort | Enthält auch `workspace_id` und `member_id`: die Mitgliedschaft in `GET /v1/me`, als die das Token handelt. Ein Token gilt nur in diesem Workspace; ein anderer in `Yuva-Workspace` ergibt `403 workspace_mismatch`. |
| Mehr als ein Schlüssel | Die angemeldete Person (`GET` und `PATCH /v1/me`, Avatare, Workspace-Logos), gelesen und ungelesen, Anheften, Stern, Tippanzeige, Versand planen, verschieben und abbrechen (`send_at`), Erwähnungen, der Benachrichtigungs-Feed, Benachrichtigungseinstellungen und Signaturen das Auflisten der eigenen Adressen sowie die [angemeldeten Apps](#anmeldesitzungen) der Person. Was Unterhaltungen zeigt, braucht `conversations:read`, das Ändern einer Signatur `messages:write`. Ein gelisteter Client meldet nur sich selbst ab. |
| Nie | Mitglieder, Einladungen, API-Schlüssel, Single Sign-on, Passkeys, Sitzungen, andere verbundene Apps und das Löschen des Kontos oder Workspace: `403 member_session_required`. |
| Single Sign-on | Eine aus einer Single-Sign-on-Sitzung freigegebene App sieht in `GET /v1/me` nur diesen Workspace und kann nichts ändern, was der Person überall gehört (`403 sso_session_scope`). Sie bleibt wie eine solche Sitzung 30 Tage nach der Zustimmung angemeldet; danach ergibt eine Erneuerung `400 invalid_grant`, und die Person meldet sich erneut über den Anbieter an. |
| Eine Freigabe je Gerät | Jede Anmeldung ist eine eigene Freigabe mit dem Namen aus `device_name`: Wird eine widerrufen, bleiben die anderen Geräte des Mitglieds angemeldet. Ein Mitglied hat höchstens 20 je Workspace; die nächste meldet das am längsten nicht benutzte Gerät ab. Über jede neue wird die Person per E-Mail informiert. |
| Push | Die App erzeugt einen Schlüssel aus 32 zufälligen Bytes und registriert ihr Gerät mit `POST /v1/me/devices` (`platform`, `environment`, `token`, `app_id`, `key`; eine Sitzung bekommt `403 member_app_required`). Danach bekommt sie, was [Web Push](configuration.md#web-push) an Browser sendet, nach denselben Einstellungen. Der Inhalt ist Base64 aus 12 Byte Nonce, dem AES-256-GCM-Chiffrat und dem Tag, mit der `id` des Geräts als zusätzlichen Daten: eine `PushNotification` mit `badge`, der Zahl der ungelesenen Einträge des Mitglieds. `GET /v1/me/devices`, `DELETE /v1/me/devices/{deviceId}` und `POST /v1/me/devices/{deviceId}/test` nehmen auch eine Mitgliedssitzung an. Eine App ohne `conversations:read` bekommt keinen Push. Wird die App abgemeldet, verschwindet ihr Gerät. `404 push_disabled` bei [`YUVA_PUSH_RELAY=off`](configuration.md#server). |
| Refresh-Tokens | 90 Tage gültig, mit jeder Erneuerung verlängert (30 Tage bei anderen Clients). Ging die Antwort verloren, darf dasselbe Refresh-Token innerhalb von 60 Sekunden noch einmal gesendet werden, solange sein Nachfolger unbenutzt ist: Die App bekommt ein neues Paar, das verlorene gilt nicht mehr. Jede spätere Wiederverwendung, auch die des verlorenen Refresh-Tokens, ergibt `400 invalid_grant` und meldet das Gerät ab; erneuern Sie daher nie parallel. |
| `Idempotency-Key` | Gehört dem Mitglied, nicht der Freigabe: Ein erneuter Versuch nach einer neuen Anmeldung sendet nicht zweimal. |

### Anmeldesitzungen

Ein Mitglied sieht und beendet seine eigenen Sitzungen; dafür ist eine Mitgliedssitzung nötig (Schlüssel und
verbundene Apps bekommen `403 member_session_required`). Die Aufrufe unter `/v1/me/apps` nehmen auch das Token
einer Mitglieds-App an.

| Aufruf | Bewirkt |
|---|---|
| `GET /v1/me/sessions` | `{"items": [...]}`, zuletzt gesehene zuerst. Jede hat `id`, `method` (`code`, `passkey` oder `sso`), `current`, `device` (etwa `Firefox on Linux`, fehlt, wenn unbekannt), `user_agent`, `created_at`, `last_seen_at` (höchstens einmal pro Minute aktualisiert) und `expires_at`. |
| `DELETE /v1/me/sessions` | Beendet alle anderen Sitzungen der Person samt Push-Abonnements und Reader-Tokens, meldet ihre Mitglieds-Apps in jedem Workspace ab und antwortet `{"revoked": n, "apps_revoked": n}`. Live-Updates schließen sich innerhalb einer Minute. |
| `GET /v1/me/apps` | `{"items": [...]}`: die angemeldeten Mitglieds-Apps der Person in jedem Workspace, zuletzt benutzte zuerst. Jede hat `id`, `client_name`, `device_name`, `workspace_id`, `workspace_name`, `created_at`, `last_used_at` (fehlt vor der ersten Anfrage) und `current`. |
| `DELETE /v1/me/apps/{grantId}` | Meldet eine App ab: `204`, oder `404 not_found`, wenn sie nicht der Person gehört oder schon abgemeldet ist. |

Das Entfernen eines Passkeys (`DELETE /v1/me/passkeys/{passkeyId}`) beendet auch die anderen Sitzungen und
meldet die Apps ab. Eine Sitzung über Single Sign-on listet nur sich selbst und die Apps ihres Workspace und kann
die anderen Sitzungen nicht beenden (`403 sso_session_scope`).

### Schlüssel

| Einstellung | Detail |
|---|---|
| Scopes, Posteingänge | Beim Anlegen festgelegt. Ein auf Posteingänge beschränkter Schlüssel kann `inboxes:manage`, `webhooks:manage` und `workspace:manage` nicht haben. |
| Ablauf | Optional, fest. Danach `401 api_key_expired`. |
| Name, Bot-Name, Avatar | Stehen an allem, was der Schlüssel schreibt. Änderbar mit `PATCH /v1/api-keys/{id}`. |

### Entwürfe

| Aufruf | Tut |
|---|---|
| `PATCH /v1/messages/{id}` | Bearbeitet einen Entwurf. |
| `DELETE /v1/messages/{id}` | Verwirft ihn. |
| `POST /v1/messages/{id}/send` | Stellt ihn zu; `sent_by` nennt, wer ihn gesendet hat. |

Bei einer Nachricht, die kein Entwurf ist: `409 not_a_draft`. Entwürfe lösen `draft.created`,
`draft.updated` und `draft.deleted` aus.

### Event-Feed und Realtime

| Regel | Detail |
|---|---|
| Aufbewahrung | 7 Tage. Eine ältere Position antwortet mit `410 cursor_expired`; Realtime sendet `resync_required`. Neu laden und bei `GET /v1/events/latest` neu beginnen. |
| `after=0` | Beginnt beim ältesten aufbewahrten Ereignis. |
| Seiten | Können weniger als `limit` enthalten, solange `has_more` true ist. |
| Scopes | `conversations:read`; Kontaktereignisse zusätzlich `contacts:read`. |
| Tippen | `typing`-Frames haben keine `id` und werden nicht erneut abgespielt. |
| Feed | `feed.changed` (leeres `data`) geht nur an das Mitglied, dessen [Feed](account.md#der-benachrichtigungsfeed) sich geändert hat, nachdem die Änderung festgeschrieben war. Es hat keine `id`, wird nicht gespeichert und nicht erneut abgespielt: rufen Sie `GET /v1/me/feed` erneut ab, wenn es eintrifft und nach einem Neuverbinden. |

### Unterhaltungen löschen

`DELETE /v1/conversations/{conversationId}` legt eine Unterhaltung in den Papierkorb. Das dürfen nur Inhaber
und Admins sowie Schlüssel und verbundene Apps mit `conversations:delete`; Agents erhalten `403 forbidden`.
Ein auf Postfächer beschränkter Schlüssel darf nur in diesen Postfächern löschen. `yuva api-key create`
lässt den Scope weg, solange Sie ihn nicht nennen.

| Regel | Detail |
|---|---|
| Papierkorb | Die Unterhaltung verschwindet für das Team, den Kontakt, Apps und Assistenten aus allen Listen, Zählungen, Suchen und Kennzahlen; niemand kann sie ändern. Zweimal ausgeführt ändert nichts. |
| Papierkorb ansehen | `GET /v1/conversations?trashed=true`, für Inhaber, Admins und `conversations:delete`; die Unterhaltung hat dann `trashed_at` und `deletes_at`. |
| Wiederherstellen | `POST /v1/conversations/{conversationId}/restore` innerhalb von 30 Tagen, mit Status, Zuständigem und Labels. Danach antwortet es mit `409 trash_expired`. |
| Nach 30 Tagen | Die stündliche Bereinigung löscht sie endgültig, mit Nachrichten, Anhängen und gespeicherten Dateien. |
| Mehrere auf einmal | `POST /v1/conversations/bulk` mit `trashed: true` oder `false` und sonst nichts, bis zu 100. |
| Der Kontakt schreibt wieder | Per E-Mail, Chat oder App beginnt eine neue Unterhaltung; die im Papierkorb wird nie wieder geöffnet. |

Im Panel finden Inhaber und Admins Löschen im Menü einer Unterhaltung und für eine Auswahl, als Kürzel `#`, und
einen Papierkorb-Tab mit Wiederherstellen.

Webhooks senden `conversation.trashed` und `conversation.restored` (Unterhaltung und Kontakt) und nach 30 Tagen
`conversation.deleted` mit nur `id`, `inbox_id` und `contact_id`. Das [Audit-Log](operations.md#audit-log)
hält fest, wer jede Unterhaltung in den Papierkorb gelegt oder wiederhergestellt hat, und die endgültige
Löschung als vom System ausgeführt.

### Eine Nachricht entfernen

`POST /v1/messages/{messageId}/redact` entfernt den Inhalt einer einzelnen Nachricht oder Notiz und lässt eine Zeile
im Verlauf stehen: "Entfernt von <Name>" mit der Uhrzeit. Die Antwort ist `200` mit der Nachricht, die `redacted_at`,
`redacted_by`, einen leeren `body` und kein `html`, keine Anhänge, Karten oder Erwähnungen hat. Inhaber und Admins
dürfen jede Nachricht entfernen, andere Mitglieder nur die Nachrichten und Notizen, die sie selbst geschrieben haben
(`403 forbidden`). Ein Schlüssel braucht `messages:redact` und darf jede Nachricht entfernen, die er sehen kann;
`yuva api-key create` lässt den Scope weg, solange Sie ihn nicht nennen.

| Regel | Detail |
|---|---|
| Entfernt | Text, HTML, Anhänge samt gespeicherten Dateien und bei E-Mail Betreff, Header und Originalnachricht, in einem Schritt. Die Dateien löscht gleich danach ein Job. |
| Bleibt | Der Autor, die Zeit, die Stelle im Verlauf und bei E-Mail der Zustellstatus. |
| Andere Kopien | Frühere Ereignisse, gespeicherte Webhook-Zustellungen und Vorschauen verlieren den Inhalt; die Nachricht verschwindet aus der Suche. |
| Zitiert vom Kontakt | Beantwortet eine spätere E-Mail des Kontakts eine entfernte E-Mail und zitiert sie ganz, werden Zitat und Original dieser E-Mail ebenfalls entfernt; was neu geschrieben wurde, bleibt. Ein Teilzitat bleibt. |
| Erste Nachricht | Wird die erste Nachricht eines Feedbacks entfernt, wird `feedback.text` geleert; wird die E-Mail entfernt, die der Unterhaltung den Betreff gab, wird der Betreff geleert. Beides sendet `conversation.updated`. |
| Noch nicht gesendete E-Mail | Eine wartende E-Mail wird nicht gesendet und zeigt `failed`. |
| Schon gesendete E-Mail | Sie bleibt im Postfach des Empfängers: Yuva kann sie nicht zurückholen. |
| Nochmal | Eine bereits entfernte Nachricht erneut zu entfernen gibt sie unverändert zurück. |
| Nicht entfernbar | Ein Entwurf (verwerfen Sie ihn mit `DELETE`) und ein Verlaufsereignis antworten mit `409 not_redactable`. Eine Unterhaltung im Papierkorb antwortet mit `404`. |

Webhooks senden [`message.redacted`](webhooks.md#ereignisse) ohne den alten Inhalt; löschen Sie jede Kopie, die Sie
aufbewahren. Das [Audit-Log](operations.md#audit-log) hält jede Entfernung fest, nie den Text.
Im Panel steht **Entfernen** bei jeder Nachricht und Notiz für Inhaber, Admins und die Autorin oder den Autor. Eine
Bestätigung nennt die Folgen, auch dass eine gesendete E-Mail im Postfach des Empfängers bleibt; `Entf` bei einer
fokussierten Nachricht öffnet sie ebenfalls. Alle, die die Unterhaltung geöffnet haben, sehen dann live die Zeile
„Entfernt von <Name>“ mit der Uhrzeit.


### Idempotenz

Jeder authentifizierte `POST` auf `/v1` und `/client/v1` akzeptiert `Idempotency-Key` (1 bis 255
druckbare ASCII-Zeichen), 24 Stunden pro Aufrufer gespeichert. `5xx`-Antworten werden nicht
gespeichert. Anmeldung, die Anfrage für die Kontaktsitzung und `/v1/me/…` ignorieren ihn.

| Wiederholung | Antwort |
|---|---|
| Gleicher Key, gleiche Anfrage | Die erste Antwort, mit `Idempotent-Replayed: true` |
| Gleicher Key, andere Anfrage | `409 idempotency_key_reused` |
| Gleicher Key, erste Anfrage läuft noch | `409 idempotency_key_in_use` |

### Server nur mit API

| Variable | Wirkung |
|---|---|
| `YUVA_PANEL=off` | Kein Panel und keine OAuth-Zustimmungsseite; API-Schlüssel funktionieren weiter. |
| `YUVA_WIDGET=off` | Kein `/yuva.js` oder `/yuva-chat.js`; die Kontakt-API bleibt. |

Siehe [Konfiguration](configuration.md#server).
