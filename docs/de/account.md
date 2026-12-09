# Ihr Konto und Benachrichtigungen

Ihr Konto gehört Ihnen, nicht einem Workspace: Name, Bild, Zeitzone und Verfügbarkeit sind in jedem Workspace
gleich, in dem Sie Mitglied sind. Diese Anleitung behandelt sie, den Benachrichtigungsfeed und das Beitreten,
Verlassen und Abmelden. Alles hier braucht Ihre angemeldete Sitzung im Panel, keinen API-Schlüssel
(`403 member_session_required`); eine Sitzung über [Single Sign-on](sso.md) kann Ihr Konto nicht ändern und
nicht auf andere Workspaces zugreifen (`403 sso_session_scope`).

## Profil und Avatar

`PATCH /v1/me` ändert Namen und Sprache. `PUT /v1/me/avatar` setzt Ihr Bild: Senden Sie einen `file`-Teil als
Multipart, PNG, JPEG oder WebP, höchstens 2 MiB und 4.096 Pixel je Seite. Yuva schneidet das Bild auf das
mittlere Quadrat zu und speichert ein PNG mit 256 × 256 Pixeln; EXIF- und Standortdaten fallen weg. Alles andere
liefert `400 invalid_image`, eine größere Datei `413 file_too_large`. Sie dürfen 10-mal pro Stunde hochladen
(`429` mit `Retry-After`). `DELETE /v1/me/avatar` entfernt das Bild.

Ihr Team sieht das Bild im Panel über `avatar_url` bei Ihnen und in `GET /v1/members`. Kunden sehen es nie: Das
Widget und die Kunden-API zeigen keine Mitgliedsbilder.

## Zeitzone und Verfügbarkeit

| Feld von `PATCH /v1/me` | Bedeutung |
|---|---|
| `time_zone` | Ein IANA-Name wie `Europe/Istanbul`. Ruhezeiten und Ihre [Berichtszusammenfassung](reports.md#7-zusammenfassungs-e-mail) richten sich danach. |
| `availability` | `auto` oder `away`; siehe [automatische Zuweisung](assignment.md). |
| `availability_until` | Mit `away`: wann Sie zurück sind, von 1 Minute bis 30 Tage im Voraus. `null` heißt abwesend, bis Sie es ändern. Dann setzt Yuva Sie auf `auto`, als hätten Sie es selbst getan, und wartende Unterhaltungen werden zur Zuweisung angeboten. `auto` zu setzen löscht den Wert. |

## Benachrichtigungen pausieren und Ruhezeiten

`notifications_paused_until` stoppt Push-Benachrichtigungen und Benachrichtigungs-E-Mails in jedem Workspace bis
zum angegebenen Zeitpunkt, höchstens 7 Tage im Voraus; `null` hebt die Pause auf. Der [Feed](#der-benachrichtigungsfeed) wird
weiterhin geschrieben, sodass Sie nach der Rückkehr alles finden.

`quiet_hours` halten Push für einen wiederkehrenden Zeitraum zurück. Geben Sie `days` (0 Sonntag bis 6 Samstag),
`start` und `end` als `HH:MM` in Ihrer Zeitzone an; sie muss vorher oder in derselben Anfrage gesetzt sein. Ein
`end` vor `start` läuft in den nächsten Tag: `22:00` bis `08:00` am Freitag endet am Samstagmorgen, und ein
Zeitraum gehört zu dem Tag, an dem er beginnt. Währenddessen wird kein Push gesendet, und die
Benachrichtigungs-E-Mail, die auf einen ungelesenen Push folgt, wartet bis zum Ende. Der Test-Push auf Ihren
eigenen Geräten wird nicht zurückgehalten. `null` entfernt die Ruhezeiten.

## Der Benachrichtigungsfeed

Der Feed ist die Liste hinter der Glocke: was Sie betrifft, neueste zuerst, in Unterhaltungen, Broadcasts und
Diskussionen, die Sie sehen können. Er enthält eine Unterhaltung, die jemand anderes Ihnen zugewiesen hat, eine
Notiz, die Sie erwähnt, eine Antwort auf eine Weiterleitung, ein verfehltes SLA-Ziel, eine fehlgeschlagene
geplante Nachricht, Post, die ein Filter an Sie weitergeleitet hat, einen
[Broadcast, der auf Ihre Freigabe wartet](broadcasts.md#freigabe-auf-gehosteten-servern), und einen Beitrag zu einer
[Ihnen zugewiesenen Idee](roadmap-board.md#eine-idee-zuweisen). Einträge bleiben 90 Tage, unabhängig von Ihren
Benachrichtigungseinstellungen.

Ein Broadcast-Eintrag trägt die `inbox_id` des Broadcasts und ein `send_at`: die Zeit, die eine offene Sign-off-Anfrage verlangt, sonst
die Zeit, für die der Broadcast geplant ist (fehlt, wenn keines zutrifft).

Ändert sich Ihr Feed (ein Eintrag kommt an oder wacht aus der Schlummerfunktion auf, oder wird in einem anderen Tab oder auf einem anderen
Gerät gelesen, erledigt, zurückgestellt oder wiederhergestellt), sendet die Echtzeitverbindung Ihnen ein Ereignis `feed.changed` mit leerem
`data`. Nur Sie erhalten es. Es wird nicht gespeichert, daher nicht nach einem Neuverbinden erneut abgespielt und steht nicht in `/v1/events`:
rufen Sie `GET /v1/me/feed` erneut ab, wenn es eintrifft und nach jedem Neuverbinden. Einträge, die der Aufbewahrungsjob entfernt, senden keines.

| Aufruf | Wirkung |
|---|---|
| `GET /v1/me/feed` | Eine Seite Einträge. `state` ist `inbox` (Standard), `snoozed` oder `done`; `inbox_id` und `product_inbox_id` grenzen ein, `event` und `unread` filtern. `total` zählt alle Seiten unter denselben Filtern, `unread` die ungelesenen Einträge in `inbox`. |
| `GET /v1/me/feed/counts` | Zahl der ungelesenen, zurückgestellten und erledigten Einträge sowie die ungelesenen je Ereignis und je Posteingang, in einem Aufruf. |
| `POST /v1/me/feed/read` | Markiert Einträge als gelesen. Das Lesen einer Unterhaltung über einen Eintrag hinaus tut dasselbe. |
| `POST /v1/me/feed/snooze` | Stellt `ids` (1 bis 100) bis `until` (1 Minute bis 366 Tage im Voraus) oder mit `until_reply: true` bis zur nächsten Nachricht des Kontakts auf `snoozed` zurück; eine Notiz weckt nicht. Senden Sie genau eines von beiden. |
| `POST /v1/me/feed/done` | Markiert `ids`, die Einträge einer Unterhaltung (`conversation_id`) oder alles im Posteingang (`all`) als erledigt; `done: false` macht es rückgängig. |

Ein zurückgestellter Eintrag kehrt innerhalb einer Minute nach seiner Zeit ungelesen und ganz oben mit
`returned_at` in den Posteingang zurück. Einen erledigten Eintrag zurückzustellen nimmt ihn aus den erledigten, und
einen zurückgestellten als erledigt zu markieren beendet das Warten. Auf eine Antwort zu warten geht nur bei
Einträgen zu einer Unterhaltung.

## Einladungen, Verlassen und Sitzungen

Die Anmeldung per Code nimmt jede Einladung an Ihre Adresse an. Um eine einzeln zu wählen:

| Aufruf | Wirkung |
|---|---|
| `GET /v1/me/invites` | Ausstehende, nicht abgelaufene Einladungen an Ihre Adresse: Workspace-Name, Rolle, wer Sie eingeladen hat und wann sie abläuft. |
| `POST /v1/me/invites/{inviteId}/accept` | Tritt mit der Rolle der Einladung bei und liefert Ihre Mitgliedschaften. |
| `POST /v1/me/invites/{inviteId}/decline` | Löscht die Einladung. `204`. |

Eine Einladung, die nicht an Ihre Adresse ging, abgelaufen, zurückgezogen oder schon beantwortet ist, liefert `404`.

`DELETE /v1/me/memberships/{workspaceId}` verlässt einen Workspace. Es funktioniert wie das Entfernen eines
Mitglieds: Ihre privaten Entwürfe gehen, und der Body legt fest, was mit jedem Ihrer persönlichen Postfächer
geschieht (`409 personal_mailbox` nennt die, die Sie nicht benannt haben). Der einzige Owner kann nicht gehen:
Machen Sie zuerst jemand anderen zum Owner (`409 last_owner`). Jede Mitgliedschaft in `GET /v1/me` zeigt
`only_owner`, `inbox_count`, `member_count` und Ihre ungelesenen Feed-Einträge, damit ein Workspace-Umschalter
warnen kann, bevor er fragt.

`GET /v1/me/sessions` listet, wo Sie angemeldet sind. `DELETE /v1/me/sessions/{sessionId}` beendet eine Sitzung
samt ihrer Push-Abos; ihre Live-Updates schließen sich innerhalb einer Minute. Die Sitzung, die Sie gerade
nutzen, liefert `409 current_session`: Melden Sie sich stattdessen ab.

## Einen Assistenten nur für Entwürfe verbinden

Wenn Sie einen [Assistenten oder eine App](mcp.md#oauth) freigeben, können Sie ihn auf Entwürfe beschränken. Eine
Verbindung nur für Entwürfe schreibt jede Nachricht als Entwurf, den ein Mitglied sendet; sie kann keine Entwürfe
senden, keine Mails weiterleiten, nicht in Diskussionen schreiben, keine Broadcasts planen oder fortsetzen und
keine Automatisierungsregel speichern, die Antworten sendet, was der Workspace [Bots](headless.md#bots-may-send) auch
erlaubt. Abgelehnte Aufrufe liefern `403 bot_sending_disabled`, und über MCP werden die Sendewerkzeuge nicht
angeboten. `GET /v1/oauth/grants` zeigt `drafts_only` für jede Verbindung; dieselbe App erneut freizugeben ersetzt
die Einstellung.

## Einen Assistenten auf einige Produkte beschränken

Auf dem Zustimmungsbildschirm können Sie einen [Assistenten oder eine App](mcp.md#oauth) auch auf einige Produkte beschränken. Der Bildschirm listet die
Posteingänge, die Sie im Workspace sehen (Owner und Admins jeden geteilten Posteingang, von den persönlichen Postfächern nur das eigene); haken Sie
an, welche die Verbindung nutzen darf. Eine beschränkte Verbindung sieht nur diese Posteingänge, über die REST-API, Ereignisse, Echtzeit und MCP, und nur,
solange Sie sie noch sehen: Ein Posteingang, auf den Sie den Zugriff verlieren oder der gelöscht wird, fällt sofort heraus, und eine Verbindung, deren
Posteingänge alle weg sind, sieht nichts. In Ihrem persönlichen Postfach hat sie keine Rechte, außer Sie haben es angehakt. Keinen zu wählen wird abgelehnt
(`400 validation_failed`); lassen Sie die Beschränkung weg, damit die Verbindung sieht, was Sie sehen.

Eine beschränkte Verbindung darf die Manager-Scopes (`inboxes:manage`, `webhooks:manage`, `workspace:manage`, `migrations:manage`, `analytics:manage`,
`audit:read`, `integrations:manage`, `fields:manage`, `automations:manage`) nicht halten und keine workspaceweiten Änderungen vornehmen, die ein Owner oder
Admin sonst könnte: Kontakte zusammenführen und löschen, SLA-Richtlinien, Berichtsziele und geteilte Analytics-Segmente. `GET /v1/oauth/grants` zeigt für
jede beschränkte Verbindung `inbox_ids`, die Posteingänge, die noch in der Beschränkung sind (leer, wenn alle weg sind); dieselbe App erneut freizugeben
ersetzt die Menge.
