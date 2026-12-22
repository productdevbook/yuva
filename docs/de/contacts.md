# Kontakte

Ein Kontakt ist eine Person, die Ihnen geschrieben, gechattet hat oder von Ihrer App oder einer Datei hinzugefügt
wurde. Der Bereich Kontakte im Panel listet sie, und alles, was er tut, steht der API unter `/v1/contacts` offen.
Diese Anleitung behandelt das Finden von Kontakten, Duplikate und Zusammenführen, die Zeitleiste eines Kontakts,
gespeicherte Kontaktansichten, den Import von Kontakten aus einer CSV-Datei, den Export als CSV, den Export aller
Daten einer Person und Tags. Kundennachrichten und Notizen
stehen in [Headless](headless.md), Listen und Einwilligung in [Mailinglisten](lists.md).

## 1. Kontakte finden

`GET /v1/contacts` listet Kontakte, neueste zuerst, oder mit `sort=last_seen` zuletzt aktive zuerst. `q` durchsucht
Namen, E-Mail-Adressen und externe IDs; `kind` ist `known` (eine E-Mail-Adresse oder eine externe ID) oder `visitor`
(keines von beiden); `has_open` behält Kontakte mit oder ohne offene Unterhaltung, die Sie sehen können;
`inbox_id` und `product_inbox_id` behalten die Kontakte eines Posteingangs oder Produkts; `blocked` behält blockierte
Kontakte (`true`) oder die übrigen (`false`); `undeliverable` behält Kontakte mit oder ohne eine Adresse, an die nichts
gesendet werden darf, weil sie zurückkam, eine Beschwerde auslöste oder von Hand unterdrückt wurde; `tag_id` behält Kontakte mit einem [Tag](#9-tags), bis zu
10-mal wiederholt solche, die alle tragen. Es braucht
`contacts:read`. Mit `lists:read` trägt jeder Kontakt außerdem `list_ids`, die Listen, auf denen er steht. Jeder Kontakt hat `online`: wahr, wenn eine Verbindung des Kontakts zum Live-Chat in
den letzten 75 Sekunden gesehen wurde, dieselbe Regel wie bei `GET /v1/contacts/{contactId}/presence`.

Um nach dem zu filtern, was Ihre App per [Identität](identity.md) sendet, geben Sie `attribute.<key>=<value>` an, zum
Beispiel `attribute.plan=pro`. Ein Kontakt passt, wenn dieses Attribut genau den Wert hält. Ein Schlüssel, der ein
[Kontakt-Eigenfeld](custom-fields.md#3-kontakte) ist, wird nach seinem Typ verglichen (eine Zahl oder `true` und `false`);
jeder andere Schlüssel passt auf den gespeicherten Text und auch auf eine Zahl oder einen Wahrheitswert, wenn der Wert
so zu lesen ist. Nutzen Sie bis zu 10 Schlüssel, jeden einmal; alle müssen passen. Ein Schlüssel mit anderen Zeichen als
Buchstaben, Ziffern, `_`, `.` und `-` (bis 64), ein wiederholter Schlüssel oder ein Wert, der nicht zum Feld passt,
liefert `400 validation_failed` mit `field`.

`GET /v1/contacts/counts` liefert die Zahlen hinter den Tabs unter denselben Filtern: `total`, `known`, `visitor` und
`has_open`. Jede Zählung bricht nach einer Sekunde ab; eine unvollendete fehlt, und `count_unavailable` ist `true`.

Im Panel bietet **Filter** unter Personen Tarif und Land, jedes Kontakt-Eigenfeld und die Kästchen für offene
Unterhaltung, gesperrt und nicht zustellbar. Ein `select`-Feld bietet seine Optionen, ein Kontrollkästchen Ja und Nein
(Nein findet Personen, deren Wert Nein ist, nicht solche ohne Wert), jedes andere Feld nimmt den genauen Wert; Enter
wendet ihn an. Lehnt die API einen Wert ab, steht ihre Meldung unter der Eingabe. **Diesen Filter speichern** hält alle
in einer Ansicht fest.

## 2. Duplikate und Zusammenführen

`GET /v1/contacts/duplicates` listet Paare, die wahrscheinlich dieselbe Person sind, seitenweise (bis zu 50 pro
Seite). Ein Paar hat den Grund `same_name` (die Namen stimmen nach Kleinschreibung, ohne Akzente und doppelte
Leerzeichen überein, mindestens 3 Zeichen; ein Name aus einem Wort braucht zusätzlich eine E-Mail-Adresse derselben
Domain, keine Freemail-Domain wie gmail.com) oder `same_external_id` (dieselbe externe ID in zwei Posteingängen und
ein passender Name). Kontakte, die nur aus persönlichen Postfächern bekannt sind, die Sie nicht lesen, bleiben
außen vor. Dauert die Suche länger als zwei Sekunden, ist die Seite leer mit `incomplete: true`.

`PUT /v1/contacts/duplicates/dismissals` mit `a` und `b` blendet ein Paar aus, das kein Duplikat ist; `DELETE` mit `a`
und `b` als Query-Parametern bringt es zurück. Eine Ablehnung entfällt, wenn einer der Kontakte gelöscht oder
zusammengeführt wird.

`POST /v1/contacts/{contactId}/merge` führt einen anderen Kontakt in diesen zusammen (`contacts:write`). Der Kontakt
im Pfad behält seine ID und übernimmt E-Mail-Adressen, externe IDs, Attribute (bei einem Schlüssel, den beide haben,
gilt sein eigener Wert), Tags, Namen und Sprache, wenn er keine hat, und jede Unterhaltung des anderen. Standardmäßig
gewinnt der Kontakt, den Sie behalten; `prefer` nennt, was stattdessen den Wert des anderen übernimmt: `name`,
`locale` oder `attributes.<key>`, jeweils nur wenn der andere einen Wert hat. Der andere Kontakt wird gelöscht;
Identitäts-Token und eingehende Mails für seine Adressen finden den behaltenen. Ein Listenabo gehört zu einer Adresse;
wer unter zwei Adressen auf derselben Liste steht, behält beide Abos, jedes mit seinem eigenen Einwilligungsverlauf.

Duplikate finden und zusammenführen ist für Owner, Admins und Schlüssel ohne Posteingangsbeschränkung. Ein
Zusammenführen steht im [Audit-Log](operations.md#audit-log) als `contact.merged`, und die Zeitleiste des Kontakts
zeigt es.

Eine externe ID trägt `verified`: `true`, wenn Ihre App sie über ein signiertes Identitäts-Token gesetzt hat, `false`,
wenn sie über `/v1`, einen Listenimport oder vor dieser Erfassung kam. Verlassen Sie sich nicht auf eine
unbestätigte ID, um zu belegen, wer jemand ist.

## 3. Zeitleiste

`GET /v1/contacts/{contactId}/timeline` zeigt, was mit einem Kontakt geschah, neueste zuerst, bis zu 50 Einträge
pro Seite. Sie wird aus dem gelesen, was Yuva ohnehin speichert, nie aus Nachrichtentext oder Betreffzeilen:

| Art | Braucht | Was |
|---|---|---|
| `conversation_started`, `conversation_closed`, `rated` | `conversations:read` | Die ID der Unterhaltung und die Bewertung. |
| `visit` | `analytics:read` | Ein [Analytics-Besuch mit Einwilligung](analytics-consent.md). |
| `subscribed`, `unsubscribed` | `lists:read` | Einwilligungsereignisse einer Liste. |
| `bounced` | | Eine Adresse des Kontakts ist zurückgekommen oder wurde als Beschwerde gemeldet. |
| `merged` | | Ein anderer Kontakt wurde in diesen zusammengeführt. |

Eine Art, die Sie nicht lesen dürfen, entfällt; Unterhaltungen, Besuche und Listen sind die der Posteingänge, auf die
Sie zugreifen können. `kinds` (kommagetrennt) behält nur die genannten.

## 4. Gespeicherte Kontaktansichten

[Gespeicherte Ansichten](headless.md#gespeicherte-ansichten) halten entweder Unterhaltungs- oder Kontaktfilter. Geben Sie beim
Anlegen `object: "contact"` an: Seine `filters` sind die von `GET /v1/contacts` (`q`, `kind`, `has_open`, `inbox_id`,
`product_inbox_id`, `blocked`, `undeliverable`, `tag_id` (mehrere durch Kommas getrennt), `sort` und `attribute.<key>`) und werden ebenso geprüft. `object` wird beim Anlegen gesetzt und
ändert sich nie; `GET /v1/views` listet jeweils die Ansichten einer `object`-Art. Ein Mitglied hält bis zu 50
persönliche Ansichten je Art, der Workspace 50 und jedes Team 50. Eine Kontaktansicht zu schreiben braucht
`contacts:read`.

## 5. Kontakte importieren

Laden Sie eine CSV-Datei mit Kontakten ohne Liste hoch: Niemand wird angemeldet, daher wird keine
Einwilligungserklärung verlangt oder gespeichert. Es läuft wie der [Import von Abonnenten](importing.md): dieselben
Dateiregeln und Grenzen, ein Import gleichzeitig pro Workspace und dieselben Schritte. Owner, Admins und Schlüssel
dürfen importieren.

| Aufruf | Wirkung |
|---|---|
| `POST /v1/contact-imports` | Lädt `file` als Multipart hoch (und optional `mapping` als JSON). `202`; der Import ist `validating`, dann `ready` mit `counts`, `columns` und `preview`. Braucht `contacts:write`. |
| `GET /v1/contact-imports`, `GET /v1/contact-imports/{importId}` | Listet Importe, neueste zuerst, oder liest einen (`contacts:read`). |
| `PATCH /v1/contact-imports/{importId}` | Ändert die Spaltenzuordnung, solange er `ready` ist; die Datei wird erneut geprüft. |
| `POST /v1/contact-imports/{importId}/start` | Startet ihn. Braucht eine auf `email` abgebildete Spalte (`422 email_column_required`). Sonst `409 not_ready` oder `409 import_running`. |
| `DELETE /v1/contact-imports/{importId}` | Bricht ihn ab und löscht die Datei. Bereits angelegte oder gefüllte Kontakte bleiben. |
| `GET /v1/contact-imports/{importId}/errors` | Die abgelehnten Zeilen als CSV, bis 7 Tage nach Ende. |

Zeilen werden über die E-Mail-Adresse gefunden. Eine Adresse, die zu einem Kontakt gehört, füllt nur dessen fehlenden
Namen, Sprache und Attribute (`existing`); jede andere gültige Adresse legt einen Kontakt an. Ungültige, doppelte und
Rollenadressen sowie Domains, die keine Mails annehmen, werden wie bei einem Listenimport abgelehnt; unterdrückte und
ausgetragene Adressen nicht, da nichts gesendet wird. Eine Spalte `external_id` wird ignoriert, da eine externe ID zu
einem Posteingang gehört. Kontakte werden zu 1.000 pro Transaktion geschrieben, ohne `contact.updated`-Ereignisse
oder Webhooks je Zeile und ohne [ausgelöste E-Mails](broadcasts.md#8-ausgelöste-e-mails); fragen Sie den Import ab, um den Fortschritt
zu sehen.

Eine Spalte `tags`, hier und beim [Import von Abonnenten](importing.md), enthält Namen Ihrer [Tags](#9-tags), durch `;`
getrennt, etwa `vip; partner`. Groß- und Kleinschreibung spielt keine Rolle. Neue und vorhandene Kontakte bekommen diese
Tags und behalten ihre eigenen; eine leere Zelle entfernt nichts. Nur vorhandene Tags werden vergeben: Ein Name, den kein
Tag hat, wird ignoriert, und `counts.unknown_tags` nennt, wie viele verschiedene Namen das waren. Legen Sie die fehlenden
Tags vor dem Start des Imports an, werden auch sie vergeben. Ein Kontakt hat höchstens 20 Tags; sind sie erreicht, bleiben
die übrigen Tags seiner Zeile weg. Ein vorhandener Kontakt in Posteingängen, die der importierende Schlüssel nicht erreicht,
bekommt keine, wie beim direkten Vergeben: `counts.not_tagged` zählt diese Zeilen, und die Datei der abgelehnten Zeilen
führt sie als `not_tagged`. Im `mapping` ist das `field` der Spalte `tags`.

## 6. Ein einzelnes Attribut ändern

`PATCH /v1/contacts/{contactId}` mit `attributes` ersetzt alle Attribute. Um einige zu ändern und den Rest zu behalten,
auch das, was Ihre App seit dem Lesen des Kontakts geschrieben hat, senden Sie `set_attributes` (`contacts:write`):

```json
{"set_attributes": {"plan": "pro", "trial_ends": null}}
```

Jeder Schlüssel wird gesetzt, `null` entfernt ihn, und nicht genannte Schlüssel bleiben. Geben Sie bis zu 50 Schlüssel
aus Buchstaben, Ziffern, `_`, `.` und `-` an (bis 64 Zeichen). Wird auch `attributes` gesendet, ein anderer Schlüssel
verwendet oder sind die Attribute zusammen größer als 16 KiB, kommt `400 validation_failed`; ein Wert, der nicht zu
einem [Kontakt-Eigenfeld](custom-fields.md#3-kontakte) passt, liefert `400 field_invalid` mit `field`. Dann wird nichts
geschrieben. Ein Ereignis `contact.updated` wird gesendet, und ein Attribut, das neu zu einer
[ausgelösten E-Mail](broadcasts.md#8-ausgelöste-e-mails) passt, startet sie, außer Sie übergeben `skip_triggers: true`.

## 7. Kontakte exportieren

`GET /v1/contacts/export` lädt jeden passenden Kontakt als eine CSV-Datei, `contacts-YYYY-MM-DD.csv`, herunter,
neueste zuerst. Es nimmt die Filter von `GET /v1/contacts` (`q`, `kind`, `has_open`, `inbox_id`,
`product_inbox_id`, `blocked`, `undeliverable`, `tag_id` und `attribute.<key>`) und `id`, bis zu 100-mal wiederholt, für nur
die genannten Kontakte. `sort`, `cursor` und `limit` gibt es nicht.

```bash
curl -OJ -H "Authorization: Bearer $YUVA_API_KEY" \
  "https://yuva.example.com/v1/contacts/export?kind=known&attribute.plan=pro"
```

| Spalte | Inhalt |
|---|---|
| `id`, `name`, `locale`, `blocked` | Der Kontakt. |
| `emails` | Die Adressen, durch Leerzeichen getrennt. |
| `external_ids` | `<Name des Posteingangs>:<externe ID>`, durch `; ` getrennt. |
| `inboxes` | Die Namen der Posteingänge des Kontakts, durch `; ` getrennt. |
| `created_at`, `last_seen_at` | RFC 3339 in UTC; `last_seen_at` ist leer, wenn der Kontakt nie aktiv war. |
| `conversations`, `open_conversations` | Anzahlen, ohne Spam. |
| `lists` | Die Namen der Listen, auf denen der Kontakt steht. Nur mit `lists:read`. |
| `tags` | Die Namen der Tags des Kontakts, durch `; ` getrennt. |
| `field_<key>` | Eine Spalte je [Kontakt-Eigenfeld](custom-fields.md#3-kontakte), in Feldreihenfolge. |
| `attr_<key>` | Eine Spalte je weiterem Attribut der exportierten Kontakte, sortiert, bis zu 200. |
| `other_attributes` | Attribute ohne eigene Spalte, als JSON-Objekt. |

Posteingänge, externe IDs, Listen und Anzahlen umfassen nur die Posteingänge, die Sie sehen können. Eine Zelle, die mit
`=`, `+`, `-`, `@`, Tabulator oder Wagenrücklauf beginnt, bekommt ein `'` vorangestellt, damit eine
Tabellenkalkulation sie nicht als Formel ausführt. Kann der Server eine spätere Seite nicht lesen, wird die Verbindung
getrennt: Prüfen Sie, ob der Download abgeschlossen ist, und verwerfen Sie eine unvollständige Datei.

Owner, Admins und Schlüssel ohne Posteingangsbeschränkung dürfen exportieren (`contacts:read`); andere erhalten
`403 forbidden`. Jeder abgeschlossene Export steht im [Audit-Log](operations.md#audit-log) als `contacts.exported`, mit
der Zahl der Kontakte und den Namen der benutzten Filter, nie mit deren Werten. Assistenten können Kontakte nicht über
[MCP](mcp.md) exportieren.

Im Panel exportieren Owner und Admins unter Personen mit **Alle Treffer exportieren** alle, die der aktuelle Tab, die
Suche und die Filter behalten, auch über die gezeigten Zeilen hinaus. Um nur einige zu exportieren, wählen Sie bis zu
100 Personen aus und klicken auf **Exportieren**.

## 8. Die Daten einer Person exportieren

Verlangt jemand eine Kopie dessen, was Sie über ihn speichern, erstellen Sie ein Archiv davon. Der Server schreibt im
Hintergrund ein ZIP:

```bash
curl -X POST -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"include_internal_notes": false, "include_attachments": true}' \
  "https://yuva.example.com/v1/contacts/$CONTACT_ID/data-exports"
```

Die Antwort ist `202` mit `id` und `status` des Exports: `queued`, `running`, `done` oder `failed`. Lesen Sie
`GET /v1/contacts/{contactId}/data-exports/{exportId}`, bis er `done` ist, und laden Sie ihn dann von `download_url`.
Hören Sie auch bei `failed` auf: Daran ändert sich nichts mehr, `error` nennt den Grund (`too_large` oder `internal`), und
Sie erstellen einen neuen.
`GET /v1/contacts/{contactId}/data-exports` listet die letzten 20; `DELETE` auf einen löscht ihn mit seiner Datei.

| Datei | Inhalt |
|---|---|
| `manifest.json` | Wann es erstellt wurde, die Optionen, wie viel von allem, und was warum fehlt. |
| `contact.json` | Name (auch wie vom Besucher eingegeben), Adressen, externe IDs, Attribute, Tags, Sprache, Gerät, ob blockiert. |
| `conversations/<id>.json` | Eine Datei je Unterhaltung, Spam und Papierkorb eingeschlossen: Betreff, Posteingang, Status, Zeiten, Bewertung, Feedback, eigene Felder, die erste und die letzte Seite und Nachrichten. |
| `attachments/<Nachrichten-ID>/<Name>` | Die Dateien dieser Nachrichten, außer bei `include_attachments` `false`. |
| `participations.json` | Nachrichten, die diese Person in Unterhaltungen anderer geschrieben hat. |
| `subscriptions.json`, `consent.json`, `suppressions.json` | Mailinglisten, der Einwilligungsnachweis und Adressen, die keine E-Mails bekommen. |
| `mailings.json` | Broadcasts und ausgelöste E-Mails: gesendet, geklickt, beantwortet, abgemeldet. |
| `discussions.json`, `visits.json`, `devices.json` | Beiträge und Stimmen, zugeordnete Analytics-Besuche, Apps und Chat-Sitzungen mit ihren Daten. |
| `notes.json` | Kontaktnotizen und Unterhaltungsnotizen. Nur mit `include_internal_notes`. |

Nicht im Archiv: die Adressfelder anderer Personen und der Mitglieder, Weiterleitungen an andere, rohe E-Mails, Entwürfe,
Push- und Sitzungstoken sowie Unterhaltungen im persönlichen Postfach eines Mitglieds; das Manifest zählt diese
Unterhaltungen und Weiterleitungen. Nachrichtentext wird so kopiert, wie er geschrieben wurde; eine darin zitierte Adresse
oder ein Name bleibt also stehen: Lesen Sie das Archiv, bevor Sie es herausgeben.

Ein Export bleibt 7 Tage und wird dann mit seiner Datei gelöscht. Er verschwindet früher, wenn der Kontakt gelöscht oder
in einen anderen zusammengeführt wird, wenn der Inhalt einer seiner Nachrichten entfernt, eine andere Person, die in
einer seiner Unterhaltungen geschrieben hat, gelöscht oder eine seiner Unterhaltungen endgültig gelöscht wird; erstellen Sie dann einen neuen. Ein Workspace führt drei zugleich aus: Der vierte erhält
`429 rate_limited` mit `Retry-After`. Ein Download vor dem Ende ergibt `409 export_not_ready`. Ein Archiv über 2 GiB
schlägt mit `error` `too_large` fehl; exportieren Sie dann ohne Anhänge.

Owner, Admins und Schlüssel ohne Posteingangsbeschränkung dürfen das, mit `contacts:read` und `conversations:read`;
Agenten erhalten `403 forbidden`. Das [Audit-Log](operations.md#audit-log) erfasst `contact.data_export_created` und für
jeden Download `contact.data_downloaded`. Assistenten können es nicht über [MCP](mcp.md).

Im Panel öffnen Owner und Admins die Person, wählen unter **Weitere Aktionen** den Punkt **Daten exportieren** und dann,
ob sie **Interne Notizen einschließen** und **Anhänge einschließen** möchten. Sie können den Dialog schließen, während die
Datei vorbereitet wird; öffnen Sie ihn wieder, um sie herunterzuladen, das Ablaufdatum zu sehen oder sie zu löschen. Sind
die Dateien zu groß, klicken Sie dort auf **Ohne Anhänge exportieren**.

## 9. Tags

Tags beschreiben Personen, zum Beispiel `vip` oder `partner`. Sie gehören dem ganzen Workspace und sind von den Labels
getrennt, die eine einzelne Unterhaltung beschreiben. Kontakte sehen sie nie.

| Aufruf | Wirkung |
|---|---|
| `GET /v1/contact-tags` | Alle Tags nach Namen: `id`, `name`, `color`, `created_at` (`contacts:read`). |
| `POST /v1/contact-tags` | Legt eines aus `name` (bis 64 Zeichen) und optional `color` (`#rrggbb`) an. |
| `PATCH /v1/contact-tags/{tagId}` | Ändert Namen oder Farbe. Kontakte und Ansichten behalten es. |
| `DELETE /v1/contact-tags/{tagId}` | Löscht es und nimmt es von jedem Kontakt und aus jeder gespeicherten Ansicht. |

Tags anlegen, ändern und löschen dürfen Owner, Admins und Schlüssel mit `contacts:write`; Agenten erhalten
`403 forbidden`. Namen sind ohne Rücksicht auf Groß- und Kleinschreibung eindeutig (`409 tag_taken`), und ein Workspace
hat höchstens 200 (`409 limit_reached`). Das [Audit-Log](operations.md#audit-log) erfasst `contact_tag.created` und
`contact_tag.deleted` mit dem Namen.

Im Panel verwalten Owner und Admins sie unter **Einstellungen › Personen-Tags**. Tags stehen auf der Seite der Person und
neben ihren Unterhaltungen, wo `$` die Auswahl öffnet. In Personen findet **Filter** alle, die jedes gewählte Tag tragen, und bei
ausgewählten Personen ändern **Tag hinzufügen** und **Tag entfernen** sie gemeinsam.

Jeder Kontakt trägt `tag_ids`, auch in [Webhooks](webhooks.md). Wer einen Kontakt ändern darf, auch ein Agent, darf ihm
Tags geben. `tag_ids` bei `POST /v1/contacts` und `PATCH /v1/contacts/{contactId}` ersetzt die Tags des Kontakts,
höchstens 20. Um bei 1 bis 100 Kontakten Tags hinzuzufügen oder zu entfernen und ihre übrigen zu behalten:

```bash
curl -X POST -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"contact_ids": ["'$CONTACT_ID'"], "add": ["'$TAG_ID'"], "remove": []}' \
  "https://yuva.example.com/v1/contacts/tags"
```

Die Antwort hat `changed`, die Zahl der geänderten Kontakte, und `failed`, eine Liste aus `contact_id`, `code` und
`detail`: `not_found` für einen Kontakt, den Sie nicht sehen, `limit_reached` für einen, der über 20 Tags käme. Die übrigen
werden geschrieben. Ein Tag, das es nicht gibt, oder dasselbe Tag in `add` und `remove` ergibt `400 validation_failed` und
ändert nichts.

Auch [Automatisierungsregeln](automation.md#4-aktionen) und [Importe](#5-kontakte-importieren) können Tags vergeben. Eine Regel,
die ein gelöschtes Tag nennt, wird nicht verändert, und ihre Läufe schlagen fehl.

Jeder Kontakt, dessen Tags sich ändern, sendet `contact.updated`, außer bei einem Import; das Löschen eines Tags nicht. Beim Zusammenführen
bleiben die Tags beider Kontakte, auch über 20. Assistenten nutzen `list_contact_tags` und `tag_contacts` über
[MCP](mcp.md).
