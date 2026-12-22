# Webhooks

Yuva schickt Ihrem Backend eine signierte HTTP-Anfrage, wenn etwas passiert, damit Sie Pushes
senden, Kontakte abgleichen oder automatisieren können. Die Anfragen folgen
[Standard Webhooks](https://www.standardwebhooks.com).

## Einen Endpunkt anlegen

Im Panel: Settings → Webhooks. Oder mit einem API-Schlüssel, der `webhooks:manage` hat:

```sh
curl -X POST https://support.example.com/v1/webhooks \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"url": "https://api.example.com/yuva/webhook", "events": ["message.created"]}'
```

Speichern Sie das Signatur-Secret (`whsec_…`) aus der Antwort; es wird nur einmal angezeigt.

## Die Signatur verifizieren

Prüfen Sie jede Anfrage am **rohen** Body, vor dem Parsen. In Go:

```go
import "github.com/productdevbook/yuva/sdk/go/webhook"

err := webhook.Verify(os.Getenv("YUVA_WEBHOOK_SECRET"), r.Header, body, 5*time.Minute)
```

Jede Standard-Webhooks-Bibliothek funktioniert ebenso.

## Schnell antworten

Antworten Sie innerhalb von 10 Sekunden mit `2xx`. Fehlschläge werden etwa 24 Stunden lang
wiederholt. Eine Zustellung kann doppelt oder in falscher Reihenfolge ankommen: Überspringen Sie
eine `webhook-id`, die Sie schon verarbeitet haben, und sortieren Sie nach `timestamp`.

## Referenz

### Ereignisse

| Typ | Wann | `data` |
|---|---|---|
| `conversation.created` | Eine Unterhaltung hat begonnen, Feedback eingeschlossen | `conversation`, `contact` |
| `conversation.updated` | Status, Zuständige, Priorität, Labels, Betreff oder Spam-Markierung haben sich geändert, sie wurde verschoben, oder der Besucher schrieb von einer anderen Seite (`latest_page`) | `conversation`, `contact` |
| `conversation.rated` | Der Kontakt hat sie bewertet (`conversation.rating`) | `conversation`, `contact` |
| `conversation.trashed`, `conversation.restored` | Eine Unterhaltung wurde in den [Papierkorb](headless.md#unterhaltungen-löschen) gelegt oder wiederhergestellt | `conversation`, `contact` |
| `conversation.deleted` | Der Papierkorb hat sie 30 Tage nach dem Ablegen endgültig gelöscht | `conversation` nur mit `id`, `inbox_id`, `contact_id` |
| `message.created` | Eine Nachricht vom oder an den Kontakt; Notizen, wenn aktiviert | `message`, `conversation`, `contact` |
| `message.redacted` | Ein Mitglied oder ein API-Schlüssel hat [den Inhalt einer Nachricht entfernt](headless.md#eine-nachricht-entfernen); Notizen, wenn aktiviert | `message`, `conversation`, `contact`; die Nachricht hat `redacted_at` und `redacted_by`, einen leeren `body` und kein `html` und keine Anhänge. Löschen Sie Ihre Kopie. |
| `message.failed` | Eine ausgehende E-Mail wurde nicht zugestellt: vom Mailserver abgelehnt oder alle Versuche verbraucht (`reason: smtp`) oder zurückgekommen (`reason: bounce`). Automatische Mails eingeschlossen, Weiterleitungen, wenn Notizen aktiviert sind. Versuche, die wiederholt werden, senden nichts; eine erneut gesendete Nachricht, die wieder fehlschlägt, sendet es noch einmal | `conversation_id`, `message_id`, `reason`, `error`, `message` |
| `feedback.created` | Feedback aus einer App, über `POST /v1/feedback` oder nach Nein aus einem [Hilfeartikel](help-center.md#kommentare-nach-nein); Feedback aus einer App kann `feedback.score` (1 bis 5) tragen, Feedback zu einem Artikel trägt `feedback.article` (`id`, `number`, `title`, `locale`, `url`) | `message`, `conversation`, `contact` |
| `contact.updated` | Ein Kontakt hat sich geändert | `contact` |
| `contact.deleted` | Ein Kontakt wurde gelöscht oder zusammengeführt (`merged_into_id`) | `contact` |
| `draft.created`, `draft.updated`, `draft.deleted` | Ein [Entwurf](headless.md#ein-bot-der-antworten-entwirft) hat sich geändert; wird er gesendet, folgt `message.created` | `message`, `conversation`, `contact` |
| `discussion.created` | Ein [Diskussions](documentation-pages.md)-Thread wurde begonnen, auch während er auf ein Mitglied wartet (`state: pending`) | `discussion` |
| `discussion.post_created` | In einem Thread wurde eine Antwort geschrieben, auch während sie auf ein Mitglied wartet | `discussion`, `post` |
| `discussion.answered` | Eine Antwort wurde als Lösung akzeptiert | `discussion`, `post` |
| `discussion.updated` | Ein Thread oder Beitrag wurde freigegeben, ausgeblendet, als Spam markiert, bearbeitet, gelöscht, gesperrt oder entsperrt, oder die Lösung wurde zurückgenommen | `discussion`, und `post`, wenn sich ein Beitrag geändert hat |
| `subscription.created` | Jemand hat eine [Liste](lists.md) des Posteingangs des Endpunkts abonniert, in jedem Zustand (`pending`, solange die Bestätigung aussteht) | `subscription`, `list`, `contact` |
| `subscription.updated` | Ein Abonnement wurde bestätigt, abgemeldet (mit `unsubscribe_reason`) oder erneut abonniert | `subscription`, `list`, `contact`, `previous_state` |
| `analytics.alert` | Eine [Analytics](analytics.md)-Website hat einen [Alert](analytics-support.md#alerts) ausgelöst: Spike, Einbruch, Goal-Einbruch, Support-Last oder neuer Referrer | `alert`, `property` |
| `broadcast.updated` | Ein [Broadcast](broadcasts.md) hat den Status gewechselt: geplant, sendend, pausiert, gesendet, abgebrochen, fehlgeschlagen oder zurück zum Entwurf, oder sein Tempo hat sich geändert | `broadcast`, `previous_state` |
| `status.component.updated` | Eine Komponente einer [Statusseite](status-pages.md) wurde angelegt, geändert oder hat einen neuen Zustand | `component`, `page`, `previous_state` |
| `status.incident.created`, `status.incident.updated`, `status.incident.resolved` | Ein veröffentlichter Vorfall oder eine Wartung wurde veröffentlicht, geändert oder gelöst bzw. abgeschlossen | `incident`, `page`, `change`, `update` |
| `status.monitor.down`, `status.monitor.up` | Ein Monitor ist ausgefallen oder hat sich erholt | `monitor`, `page`, `incident_id` |
| `help.article.published`, `help.article.unpublished`, `help.article.deleted` | Die Übersetzung eines Artikels eines [Hilfecenters](help-center.md) wurde veröffentlicht, zurückgezogen oder gelöscht (ein ganzer Artikel, wenn `locale` fehlt). Wird ein veröffentlichter Artikel [intern](help-center.md#interne-artikel), kommt `unpublished` für jede Übersetzung, und `published`, wenn er wieder öffentlich ist | `center_id`, `article_id`, `number`, `visibility` (`public` oder `internal`), `locale`; bei Veröffentlichung `title` und `url`; ein interner Artikel hat weder `title` noch `url` |
| `changelog.entry.published`, `changelog.entry.unpublished`, `changelog.entry.deleted` | Ein [Neuigkeiten](whats-new.md)-Eintrag wurde veröffentlicht (auch planmäßig oder wenn eine veröffentlichte Übersetzung ersetzt wurde), zurückgezogen, oder ein veröffentlichter Eintrag wurde gelöscht | `changelog` (`id`, `name`, `url`), `entry` (`id`, `number`, `labels`, `published_at`, `translations` mit `locale`, `title`, `url`) |
| `discussion.stage_changed` | Eine Idee der [Roadmap](roadmap-board.md) wurde in eine andere Phase verschoben | `discussion`, `from`, `to`, `linked` (mit der Idee verknüpftes Feedback) |
| `conversation.sla_warning`, `conversation.sla_breached` | Ein Ziel einer [SLA-Richtlinie](sla.md#7-warnungen-und-verstöße) ist bald fällig oder wurde verfehlt; einmal je Ziel | `target`, `due_at`, `conversation`, `contact` |
| `conversation.ai_handed_over` | Der [KI-Agent](ai-agent.md) hat eine Unterhaltung an das Team übergeben; kommt nach `conversation.updated`. Geht nur an Endpunkte, die den Typ aufführen | `conversation`, `reason`, `message_id` (die wartende Nachricht des Kunden; fehlt, wenn keine wartet) |
| `team.created`, `team.updated`, `team.deleted` | Ein Team wurde angelegt, geändert (Name, Beschreibung, Mitglieder, Posteingänge) oder gelöscht; siehe [Teams](headless.md#teams) | das Team (`id`, `name`, `description`, `member_ids`, `inbox_ids`) und bei `team.updated` `removed_member_ids` |
| `automation.triggered` | Die `send_webhook`-Aktion einer [Automatisierungsregel](automation.md#8-webhook-aktion) ist gelaufen. Geht nur an den Endpunkt, den die Aktion nennt; lässt sich nicht in `events` eintragen | `rule` (`id`, `name`), `trigger`, `conversation`, `contact` |

Jeder Body hat `type`, `timestamp` (wann es passiert ist), `workspace_id`, `inbox_id` (nicht bei
Kontaktereignissen) und `data`. `data.contact.online` ist `false`, wenn der Kontakt keine
Live-Verbindung hat: der Moment für einen [Push](mobile.md#4-push-benachrichtigungen). Die
vollständigen Schemas stehen im Abschnitt `webhooks` von
[openapi.yaml](../../openapi/openapi.yaml).

Die `conversation` dieser Ereignisse trägt `fields`, die Werte der [benutzerdefinierten Felder](custom-fields.md) nach Schlüssel (`{}`, wenn keiner gesetzt ist).

Team-Ereignisse haben kein `inbox_id`. Ein auf einen Posteingang beschränkter Endpunkt erhält die Ereignisse der Teams mit Zugriff auf diesen Posteingang, mit nur diesem Posteingang in `inbox_ids`; ein Endpunkt für den ganzen Workspace erhält alle.

### Felder eines Endpunkts

| Feld | Bedeutung |
|---|---|
| `url` | Öffentliches `http` oder `https`. Private und reservierte Adressen werden abgelehnt, außer `YUVA_WEBHOOK_ALLOW_PRIVATE` ist gesetzt ([Konfiguration](configuration.md#webhooks)). |
| `events` | Zu sendende Ereignistypen. |
| `inbox_id` | Nur dieser Posteingang; ohne Angabe der ganze Workspace. |
| `include_notes` | Sendet auch Notizen von Mitgliedern und Weiterleitungen. Standardmäßig aus. |

### Signatur

| Header | Bedeutung |
|---|---|
| `webhook-id` | Bei jeder Wiederholung gleich. |
| `webhook-timestamp` | Unix-Sekunden. Lehnen Sie Werte ab, die einige Minuten abweichen. |
| `webhook-signature` | `v1,` + `base64(HMAC-SHA256(key, "<id>.<timestamp>.<raw body>"))`, wobei `key` das Base64-dekodierte Secret nach `whsec_` ist. Während einer Rotation zwei, durch Leerzeichen getrennt. |

### Zustellung

| Regel | Detail |
|---|---|
| Wiederholungen | Nach 5 s, 1 min, 5 min, 30 min, 1 h, 2 h, 4 h, 8 h, 9 h, plus bis zu 10 %. Weiterleitungen zählen als Fehlschlag. |
| Deaktiviert | Nach 24 Stunden mit Fehlschlägen oder einem `410 Gone`. Inhaber und Admins erhalten eine E-Mail mit Grund und Link, sofern der Server E-Mails sendet, und das Audit-Protokoll verzeichnet `webhook.disabled`. Im Panel wieder aktivieren. |
| Secret rotieren | `POST /v1/webhooks/{webhookId}/secret`; das alte signiert noch 24 Stunden lang mit. |
| Protokoll | Die letzten 100 Versuche: `GET /v1/webhooks/{webhookId}/deliveries`, `GET /v1/webhooks/{webhookId}/attempts`. |
| Erneut zustellen | `POST /v1/webhooks/{webhookId}/deliveries/{deliveryId}/redeliver`. |
