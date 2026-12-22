# Support-Ablauf

Unterhaltungsnummern, Priorität, Zurückstellen, Follower, Aufteilen, Protokolle und Exporte: die Werkzeuge,
mit denen ein Support-Team seine Arbeit verteilt und nichts verpasst.

## Unterhaltungsnummern

Jede Unterhaltung hat eine Nummer wie `#1234`, sichtbar in der Liste und über der Unterhaltung. Suchen Sie
nach `#1234`, um sie zu öffnen; eine zusammengeführte Unterhaltung öffnet die, in die sie aufgegangen ist.
Eine Unterhaltung im Spam oder Papierkorb findet man nur in dieser Ansicht.

Kunden sehen die Nummer weder im Chat noch in den Apps. Um sie in einer E-Mail zu nennen, schreiben Sie
`#{{conversation.number}}` in eine gespeicherte Antwort, ein Makro oder eine
[Regelantwort](automation.md#variablen-in-der-antwort). In einer neuen E-Mail ohne Unterhaltung bleibt es leer.

## Priorität

Eine Unterhaltung ist `Dringend`, `Hoch`, `Normal` oder `Niedrig`.

- Setzen Sie sie in der Unterhaltung (Taste `v`), für eine Auswahl von Unterhaltungen oder mit einer
  [Regel](automation.md#4-aktionen). Eine [SLA-Richtlinie](sla.md) kann darauf zutreffen.
- Im Posteingang filtern Sie nach **Priorität** und sortieren mit **Höchste Priorität zuerst**.
- Eine Auswahl lässt sich auch einem **Team** geben oder auf **Kein Team** setzen. Unterhaltungen in einem
  Posteingang, auf den das Team keinen Zugriff hat, werden abgelehnt und bleiben ausgewählt.

## Zurückstellen

Endet eine Zurückstellung durch Zeitablauf, zeigt die Unterhaltung **Zurück aus der Zurückstellung**, bis Sie
antworten oder ihren Status ändern. Sie wird für die zuständige Person, sonst für das Mitglied, das sie
zurückgestellt hat, als ungelesen markiert; diese Person wird auch [benachrichtigt](#benachrichtigungen). Eine
durch die Nachricht eines Kunden wieder geöffnete Unterhaltung trägt keine Markierung.

## Folgen

Wählen Sie im Menü der Unterhaltung **Folgen** (Taste `+`), um von einer Unterhaltung zu erfahren, die Ihnen
nicht zugewiesen ist. Die Follower stehen neben der Unterhaltung; nur Sie selbst können sich hinzufügen oder
entfernen.

Um automatisch zu folgen, schalten Sie unter Einstellungen → Sie → Benachrichtigungen **Wenn ich antworte oder
eine Notiz schreibe** oder **Wenn mich jemand in einer Notiz erwähnt** ein. Beides ist aus, bis Sie es
einschalten.

## Benachrichtigungen

Wählen Sie unter Einstellungen → Sie → Benachrichtigungen für jede Art Push, E-Mail, beides oder nichts, auch
je Posteingang.

| Art | Standard | Sie werden informiert, wenn |
|---|---|---|
| Eine zurückgestellte Unterhaltung kommt zurück | Push | die Zurückstellung einer Ihnen zugewiesenen Unterhaltung endet oder einer, die Sie zurückgestellt haben und der niemand zugewiesen ist. |
| Aktivität in einer Unterhaltung, der ich folge | Push | der Kontakt schreibt oder jemand anderes antwortet oder eine Notiz schreibt. |
| Eine Antwort konnte nicht zugestellt werden | Push und E-Mail | eine von Ihnen gesendete Nachricht oder eine in einer Unterhaltung, für die Sie zuständig sind, scheitert oder zurückkommt. |
| Meinem Team wird eine Unterhaltung zugewiesen | Push | sie Ihrem Team gegeben wird und niemand zugewiesen ist. Auch die späteren Nachrichten gehen an das Team statt an alle mit Zugriff. |
| Eine Unterhaltung wird schlecht bewertet | Push und E-Mail | sie Ihnen zugewiesen ist oder Sie zuletzt geantwortet haben und niemand zugewiesen ist. |

Dazu gehört:

- [SLA-Warnungen und -Verstöße](sla.md#mitglieder-benachrichtigungen) und
  [geschlossene Tage](sla.md#geschlossene-tage).
- [Ein Kanal, der nicht senden kann](email.md#wenn-ein-kanal-nicht-senden-kann), und ein von Yuva
  [abgeschalteter](webhooks.md#zustellung) Webhook werden Inhabern und Admins gemeldet.
- Eigene Systeme können auf den [Webhook `message.failed`](webhooks.md#ereignisse) hören.

## Eine Unterhaltung aufteilen

Bringt ein Kunde etwas Neues auf, verschieben Sie es in eine eigene Unterhaltung: Wählen Sie bei einer seiner
Nachrichten **Ab hier aufteilen…** (Taste `%`), verschieben Sie nur diese Nachricht oder sie und alle späteren
und geben Sie auf Wunsch einen Betreff an.

- Die neue Unterhaltung ist offen, mit demselben Kontakt, Posteingang, derselben Priorität, demselben Team,
  denselben Labels und Feldern und einer neuen Nummer. Follower werden nicht übernommen. Beide Verläufe
  verlinken aufeinander.
- Niemand wird benachrichtigt, und es laufen weder Regeln noch automatische Antworten.
- Eigene Nachrichten oder Notizen lassen sich nicht allein abtrennen, und es darf nichts Leeres zurückbleiben.
  Feedback, Spam, Unterhaltungen im Papierkorb und nicht gesendete lassen sich nicht aufteilen. In einem
  persönlichen Postfach darf das nur der Inhaber.
- Es gibt kein Rückgängig; [führen Sie beide zusammen](headless.md#unterhaltungen-zusammenführen), um sie
  wieder zu vereinen.

## Ein Protokoll senden

**Protokoll per E-Mail senden…** im Menü der Unterhaltung (Taste `&`) schickt dem Kontakt eine Kopie an eine
seiner Adressen. Der Posteingang braucht einen [E-Mail-Kanal](email.md), der senden kann. Es enthält die
letzten 200 Nachrichten, ohne Notizen, Entwürfe und Weiterleitungen; je Unterhaltung höchstens 3 pro Stunde.

Chat-Besucher können selbst eine Kopie anfordern, siehe [Protokolle](widget.md#protokolle). Die API steht unter
[Ein Protokoll senden](email.md#ein-protokoll-senden). Die mobilen Apps haben keine Protokolle.

## Dateien an gespeicherten Antworten und Makros

Unter **Anhänge** einer gespeicherten Antwort oder eines Makros fügen Sie bis zu 10 Dateien hinzu. Sie werden
sofort hinzugefügt und entfernt, unabhängig von Speichern. Beim Einfügen der Antwort hängen die Dateien an
Ihrer Nachricht; vor dem Senden können Sie jede entfernen. Eine Nachricht fasst insgesamt 10 Dateien, und
gesendete Nachrichten behalten ihre Kopie.

## Unterhaltungen exportieren

Inhaber und Admins exportieren unter Einstellungen → Workspace → Exporte. Wählen Sie JSON oder CSV und auf
Wunsch einen Posteingang, eine Person, einen Zeitraum und **Interne Notizen einschließen** (das fügt auch die
Weiterleitungen hinzu).

- Der Download ist eine ZIP-Datei und wird 7 Tage aufbewahrt. Anhänge sind nur mit Namen aufgeführt.
- Spam, Papierkorb, persönliche Postfächer und Entwürfe fehlen.
- Es läuft ein Export auf einmal, höchstens 5 in 24 Stunden. Wird ein Kontakt, eine Unterhaltung endgültig oder
  eine Nachricht gelöscht, werden die vorhandenen Exporte gelöscht.

## API

| Anfrage | Zweck | Scope |
|---|---|---|
| `GET /v1/conversations?number=1234` | Findet eine Unterhaltung nach Nummer. | `conversations:read` |
| `GET /v1/conversations?priority=urgent,high&sort=priority` | Filtert und sortiert nach Priorität. | `conversations:read` |
| `POST /v1/conversations/bulk` | Setzt `priority` oder `team_id` für viele. | `conversations:write` |
| `PUT`, `DELETE /v1/conversations/{conversationId}/follow` | Folgen und nicht mehr folgen; `?following=true` listet Ihre. Mitglieder und OAuth-Token, keine API-Keys. | `conversations:read` |
| `PATCH /v1/me/notifications` | `follow_on_reply`, `follow_on_mention` und die Arten oben. | Mitgliedersitzungen |
| `POST /v1/conversations/{conversationId}/split` | `message_id`, `include_later`, `subject`. | `conversations:write` |
| `POST /v1/conversations/{conversationId}/transcript` | `to`, eine Adresse des Kontakts. | `conversations:read`, `messages:write` |
| `POST /v1/conversation-exports`, `GET …/{exportId}/download` | `format`, `inbox_id`, `contact_id`, `since`, `until`, `include_notes`. | `conversations:export` |

Keys und Scopes erklärt [Headless](headless.md#scopes), Assistenten [MCP](mcp.md).
