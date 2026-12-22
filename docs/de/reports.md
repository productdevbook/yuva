# Berichte

Berichte zählen die Arbeit Ihres Teams: geöffnete, geschlossene und wieder geöffnete Unterhaltungen,
Antworten, wie schnell Sie antworten und lösen, ob Sie Ihre [SLA](sla.md)-Ziele eingehalten haben und wie
Kundinnen und Kunden Sie bewertet haben. Fragen Sie jeden Zeitraum bis zu 13 Monaten ab, nach Tag, Woche
oder Monat, aufgeschlüsselt nach Posteingang, Kanal, Label, Team oder Mitglied, und laden Sie ihn als CSV herunter. Der Bereich Berichte im Panel hat dafür den Tab Trends; die Tabs Übersicht, Bewertungen und Team zeigen heute, die letzten 7 und die letzten 30 Tage. Die API und der MCP-Server unten liefern dieselben Zahlen an Ihre eigenen Werkzeuge.

## Der Tab Trends

Öffnen Sie Berichte › Trends. Wählen Sie einen Zeitraum (eine Vorgabe bis zu 12 Monaten oder eigene Daten bis zu 13 Monaten), Tag, Woche oder Monat und schlüsseln Sie die Zahlen nach Posteingang, Kanal, Label, Team oder Mitglied auf. Filter grenzen den Bericht auf einen Posteingang, Kanal, ein Label, Team oder Mitglied oder auf eine Herkunft ein. Kennzahlenkacheln zeigen jede Zahl im Vergleich zum Vorzeitraum, Diagramme zeigen Volumen und Antwortzeiten, eine sortierbare Tabelle listet die Gruppen. Ein Hinweis „Daten bis“ sagt, wie weit die Zählungen reichen. **Als CSV exportieren** lädt herunter, was Sie sehen.

## 1. Was gezählt wird

| Zahl | Zählt |
|---|---|
| `opened` | Im Zeitraum begonnene Unterhaltungen. Spam ist ausgenommen. |
| `closed` | Jedes Schließen, auch bei einer mehrfach geschlossenen Unterhaltung. |
| `reopened` | Ein Wechsel von geschlossen zu einem anderen Status. |
| `replies` | Von Mitgliedern gesendete Antworten, auch ein Bot-Entwurf, den ein Mitglied gesendet hat. |
| `first_replies` | Unterhaltungen, deren erste Antwort eines Mitglieds in den Zeitraum fällt, mit Median und p90 in Sekunden (`first_reply_median_seconds`, `first_reply_p90_seconds`). |
| `resolutions` | Schließungen nach einer Nachricht der Kundschaft, mit Median und p90 in Sekunden. Die Uhr beginnt bei der ersten Kundennachricht nach der vorherigen Schließung. |
| `sla` | Eingehaltene und verfehlte Ziele für `first_reply`, `next_reply` und `resolution`. |
| `ratings` | `good` und `bad`, gezählt an dem Tag, an dem die Kundschaft bewertet hat. Feedback wird nie bewertet. |

Der [KI-Agent](ai-agent.md) hat einen eigenen Bericht (Berichte › KI-Agent); seine Antworten zählen hier nicht.

Antworten, die Bots, [Automatisierungsregeln](automation.md) und automatische Antworten senden, werden nie
gezählt, weder als Antwort noch als erste Antwort. Unterhaltungen im Papierkorb und importierter Verlauf
sind ausgenommen. Ein Median oder p90 ohne Messwerte fehlt in der Antwort.

Median und p90 liegen innerhalb von 2,5 % des genauen Werts. Die Zahlen von heute stimmen mit der Übersicht
im Panel überein.

## 2. Zeitzonen und Zeiträume

`from` und `to` sind lokale Tage in `timezone` (ein IANA-Name wie `Europe/Istanbul`; standardmäßig `UTC`),
`to` ist eingeschlossen. Zwischen beiden dürfen höchstens 13 Monate liegen. Tage nach heute sind leer. Eine
Woche läuft von Montag bis Sonntag, außer Sie geben `week_start` an (`monday`, `sunday` oder `saturday`); Wochen
sind Kalenderwochen in Ihrer Zeitzone, eine Woche mit Zeitumstellung ist also eine Stunde länger oder kürzer. Eine
durch `from` angeschnittene Woche oder ein Monat beginnt dort. Der Bericht listet jeden Zeitraum auf, auch leere.

## 3. Gruppierung und Filter

`group_by` schlüsselt jede Zahl nach `inbox`, `channel`, `label`, `team`, `member` oder `sla_policy` auf. Jede
Gruppe hat eigene Summen und eine eigene Reihe. Zahlen ohne Team, Mitglied oder Kanal landen in einer Gruppe ohne
`key`. Eine Unterhaltung zählt unter jedem ihrer Labels; ohne Label kommt sie in der Gruppierung `label`
nicht vor.

Geben Sie zwei Schlüssel an, zum Beispiel `group_by=inbox,member`, um jede Zahl nach beiden aufzuschlüsseln. Jede
Gruppe hat dann `key` für den ersten und `key2` für den zweiten, und die Gruppen eines `key` ergeben zusammen die
Gruppe dieses `key` in einem Bericht nur nach dem ersten Schlüssel. Ein Bericht hat höchstens 500 Gruppen: mehr
liefert `400 too_many_groups`; grenzen Sie mit einem Filter oder einem kürzeren Zeitraum ein.

`sla_policy`-Gruppen enthalten nur die `sla`-Zahlen, je [Richtlinie](sla.md) zum Zeitpunkt des Ergebnisses, und
brauchen `sla` unter den Metriken. Ergebnisse einer gelöschten Richtlinie und Ergebnisse, die gezählt wurden, bevor
Richtlinien erfasst wurden, und seither nicht neu aufgebaut sind (beim Upgrade älter als 31 Tage), landen in der
Gruppe ohne `key`.

Eine Zahl gehört dem Mitglied, das die Arbeit getan hat: dem Autor einer Antwort, wer geschlossen oder
wieder geöffnet hat, wer die erste Antwort gesendet hat, wer für eine Lösung geschlossen hat. Geöffnete
Unterhaltungen und Bewertungen gehören der zugewiesenen Person, SLA-Ergebnisse der zugewiesenen Person und
dem Team, die die Unterhaltung zum Zeitpunkt des Ergebnisses hatte.

`inbox_id`, `channel_kind` (`email`, `chat`, `app` oder `api`), `label_id`, `team_id` und `member_id`
grenzen den Bericht auf je eines davon ein. `metrics` beschränkt ihn auf einige von `opened`, `closed`,
`reopened`, `replies`, `first_reply`, `resolution`, `sla` und `ratings`; ohne Angabe erhalten Sie alle.

Labels und Team sind die, die eine Unterhaltung hatte, als ihr Zeitraum zuletzt gezählt wurde.

### Herkunft

`origin` teilt die Zahlen danach, woher eine Unterhaltung kam. `outbound` ist eine Unterhaltung, die auf
E-Mails antwortet, die Sie gesendet haben: eine Antwort auf einen Broadcast oder eine ausgelöste E-Mail
oder gestaltete Outreach-Mails. `support` ist jede andere Unterhaltung. `origin=support` liefert nur die
Support-Zahlen, ohne Antworten auf von Ihnen gesendete E-Mails; `origin=outbound` nur diese Antworten.
Ohne `origin` werden beide gezählt, wie bisher. Auf der Berichtsseite bietet **Herkunft** dieselbe Auswahl.

Eine Unterhaltung zählt mit der Herkunft, die sie hatte, als ihr Zeitraum zuletzt gezählt wurde. Zeiträume,
die gezählt wurden, bevor Herkünfte gespeichert wurden, und seitdem nicht neu aufgebaut wurden (beim Upgrade
älter als 31 Tage), zählen jede Unterhaltung als `support`.

### Stoßzeiten

`GET /v1/reports/hours` zeigt, wann Kundinnen und Kunden schreiben, damit Sie planen können, wer wann arbeitet: 168
Zellen, je eine pro Wochentag und lokaler Stunde, mit den geöffneten Unterhaltungen und der Zeit, die alle, die in
dieser Stunde geschrieben haben, auf die erste Antwort gewartet haben. Der Aufruf nimmt `from`, `to`, `timezone` und
die Filter oben, auch `product_inbox_id` und `origin`, aber weder `granularity`, `metrics`, `group_by` noch
`week_start`.

- `opened` ergibt über alle Zellen `opened` im Bericht desselben Zeitraums. Bei der Umstellung auf Winterzeit zählt
  die doppelte Stunde in einer Zelle; die bei der Umstellung auf Sommerzeit übersprungene bleibt an dem Tag leer.
- `first_replies` und `first_reply_median_seconds` zählen in der Stunde, in der die Kundschaft zuerst geschrieben hat.
  Der Bericht zählt eine erste Antwort, wenn sie gesendet wurde, deshalb weichen beide ab: Eine Nachricht vom
  Sonntagabend, die am Montagmorgen beantwortet wird, steht hier in der Zelle vom Sonntag und dort in den Zahlen vom
  Montag.
- Eine Antwort an einem späteren Tag ergänzt die nächtliche Zählung, bis 31 Tage nach der Nachricht.

Im Panel zeigt Berichte › Support diese Zellen als **Wann Unterhaltungen eingehen**, für den Zeitraum und die Filter
der Seite: eine Zeile je Wochentag ab dem ersten Wochentag Ihres Workspace, eine Spalte je Stunde. Kräftigere Zellen
haben einen höheren Wert; wechseln Sie zwischen **Unterhaltungen** und **Erste Antwort**, der medianen Wartezeit.
Zeigen Sie auf eine Zelle, tippen Sie sie an oder gehen Sie mit den Pfeiltasten hin, um ihren Wert zu lesen. **CSV
herunterladen** speichert dieselben Zellen.

### Ziele

Ein Ziel ist ein Vorsatz für eine Zahl, der neben der gemessenen Zahl angezeigt wird. Legen Sie die Ziele des
Workspace fest und geben Sie einem Posteingang eigene: In den Berichten dieses Posteingangs ersetzt sein Ziel das
Ziel des Workspace für dieselbe Metrik. Es gibt sechs Metriken, je höchstens ein Ziel.

| Metrik | Wert |
|---|---|
| `first_reply_median`, `first_reply_p90`, `resolution_median`, `resolution_p90` | Sekunden. |
| `sla_met_share`, `good_rating_share` | Promille, 1 bis 1000: `950` sind 95 %. |

`GET /v1/report-targets` listet die Ziele des Workspace und der Posteingänge, die der Aufrufer sieht, die des
Workspace zuerst (`reports:read`). `PUT /v1/report-targets` ersetzt die Ziele eines Bereichs: Senden Sie `inbox_id`
für einen Posteingang oder lassen Sie es für den Workspace weg, und `targets` als Liste aus `metric` und `value`
(höchstens 6). Eine Metrik, die Sie weglassen, verliert ihr Ziel; eine, die bleibt, behält ihre ID. Die Antwort ist
die vollständige Liste. Owner und Admins dürfen das, ebenso Schlüssel mit `workspace:manage`, die nicht auf
Posteingänge beschränkt sind; Agents erhalten `403 forbidden`. Eine wiederholte Metrik, ein Wert unter 1 oder ein
Anteil über 1000 liefert `400 validation_failed`, ein Posteingang eines anderen Workspace `404`. Ein Bericht trägt
die für ihn geltenden Ziele als `targets`, für den angefragten `inbox_id` oder `product_inbox_id`.

## 4. Wer was sieht

Ein Bericht deckt die Posteingänge ab, die der Aufrufer sehen kann. Inhaber und Admins sehen jeden
Posteingang, Agenten nur die Posteingänge, auf die sie oder ihre Teams Zugriff haben, und ein auf
Posteingänge beschränkter API-Schlüssel nur diese. Wer einen Posteingang abfragt, den er nicht sehen kann,
erhält `404`.

## 5. Wie aktuell die Zahlen sind

Yuva speichert Zählungen pro Viertelstunde, damit ein lokaler Tag in jeder Zeitzone exakt ist. Heute wird
alle paar Minuten neu gezählt, die letzten 31 Tage jede Nacht; dabei werden Label- und Teamänderungen
übernommen. Alles, was neuer ist als die letzte Zählung, wird live ergänzt, die Summen von heute sind also
aktuell. Auf einem frisch aktualisierten Server wird der Verlauf im Hintergrund gezählt: `built_until` in
der Antwort sagt, wie weit die Zählungen reichen, spätere Zeiträume sind leer, bis sie aufgeholt haben. Nach
dem Upgrade von einer Version ohne [Stoßzeiten](#stoßzeiten) werden deren erste Antworten im Hintergrund aus den noch
vorhandenen Unterhaltungen ergänzt, die neuesten Tage zuerst; Zeiträume, deren Unterhaltungen gelöscht sind, behalten
`opened`, zeigen aber keine ersten Antworten.

Die Zählungen enthalten nur Zahlen und IDs: keinen Nachrichtentext, keine Namen oder Adressen von Kunden.
Sie werden mit dem Workspace gelöscht. Die [Aufbewahrung](operations.md#aufbewahrung) löscht sie nicht:
Zeiträume, deren Unterhaltungen durch die Aufbewahrung entfernt wurden, behalten ihre Zahlen.

## 6. API

Verwenden Sie einen [API-Schlüssel](headless.md#scopes) oder eine OAuth-Verbindung mit dem Scope
`reports:read`. Jedes Mitglied darf ihn halten; Schlüssel, die ohne benannte Scopes angelegt werden, haben
ihn, ältere Schlüssel nicht.

```sh
curl -G https://support.example.com/v1/reports \
  -H "Authorization: Bearer $YUVA_API_KEY" \
  -d from=2026-09-01 -d to=2026-09-30 -d timezone=Europe/Istanbul \
  -d granularity=week -d group_by=inbox -d metrics=opened,closed,first_reply
```

Die Antwort enthält `totals`, eine `series` mit einem Eintrag je Zeitraum und mit `group_by` `groups`, jede
mit eigenen `totals` und `series`, dazu `built_until`. Posteingänge, Labels, Teams und Mitglieder erscheinen
als IDs; ihre Namen lesen Sie über deren eigene Endpunkte.

`GET /v1/reports/export` nimmt dieselben Parameter und liefert eine CSV-Datei: eine Kopfzeile, dann eine
Zeile je Zeitraum, mit `group_by` je Gruppe und Zeitraum. Die Spalten sind `period` (der erste Tag des
Zeitraums), mit `group_by` außerdem `group_id` und `group_name` (mit einem zweiten Schlüssel auch `group2_id` und `group2_name`), dann `opened`, `closed`, `reopened`,
`replies`, `first_replies`, `first_reply_median_seconds`, `first_reply_p90_seconds`, `resolutions`,
`resolution_median_seconds`, `resolution_p90_seconds`, `sla_first_reply_met`, `sla_first_reply_breached`,
`sla_next_reply_met`, `sla_next_reply_breached`, `sla_resolution_met`, `sla_resolution_breached`,
`ratings_good` und `ratings_bad`, beschränkt auf die gewählten Metriken. Eine Zeit ohne Messwert ist eine
leere Zelle. Zellen, die mit `=`, `+`, `-`, `@`, Tab oder Wagenrücklauf beginnen, erhalten ein führendes
`'`, damit eine Tabellenkalkulation sie nicht ausführt.

`GET /v1/reports/hours` antwortet mit `opened` und `cells`, je mit `weekday` (1 ist Montag, 7 ist Sonntag), `hour`
(0 bis 23), `opened`, `first_replies` und `first_reply_median_seconds`, das fehlt, wenn niemand eine Antwort bekam.
`GET /v1/reports/hours/export` liefert dieselben Zellen als CSV: 168 Zeilen mit `weekday` (`monday` bis `sunday`),
`hour`, `opened`, `first_replies` und `first_reply_median_seconds`.

| Parameter | |
|---|---|
| `from`, `to` | Pflicht. Erster und letzter lokaler Tag. |
| `timezone` | IANA-Name; standardmäßig `UTC`. |
| `granularity` | `day` (Standard), `week` oder `month`. |
| `metrics` | Wiederholen oder mit Komma trennen; standardmäßig alle. |
| `group_by` | Eines oder zwei von `inbox`, `channel`, `label`, `team`, `member` und `sla_policy`, kommagetrennt. |
| `week_start` | `monday` (Standard), `sunday` oder `saturday`, mit `granularity=week`. |
| `inbox_id`, `channel_kind`, `label_id`, `team_id`, `member_id` | Filter. |
| `origin` | `support` oder `outbound`; ohne Angabe beide. Siehe [Herkunft](#herkunft). |

## 7. Zusammenfassungs-E-Mail

Jedes Mitglied kann die Zahlen per E-Mail erhalten: Einstellungen › Benachrichtigungen bietet eine wöchentliche oder
monatliche Zusammenfassung. Sie kommt am ersten Tag der Woche (wöchentlich: die letzten 7 abgeschlossenen Tage; der `week_start` des Workspace, standardmäßig Montag) oder am 1. des Monats
(monatlich: der letzte Monat) um 08:00 in Ihrer eigenen [Zeitzone](account.md#zeitzone-und-verfügbarkeit), sonst in der [Zeitzone](operations.md#workspace-einstellungen) des Workspace,
ohne beide in UTC, einmal pro Zeitraum. Sie enthält die Summen (geöffnet, geschlossen, Antworten, mediane erste Antwort
und Lösung, erfüllte SLA), jede Zahl gegen ihr Ziel, eine Zeile je Posteingang und Links ins Panel, und nichts aus
Unterhaltungen. Sie deckt die Posteingänge ab, die Sie beim Versand sehen können; wählen Sie einige (bis 100), um sie
einzugrenzen.

| Aufruf | Wirkung |
|---|---|
| `GET /v1/me/report-subscription` | Ihre Wahl: `cadence` (`none`, `weekly` oder `monthly`), `inbox_ids` (leer für jeden Posteingang, den Sie sehen) und `last_sent_at`. |
| `PUT /v1/me/report-subscription` | Setzt `cadence` und optional `inbox_ids`; ein Posteingang, den Sie nicht sehen, liefert `404`. `none` beendet die Mail. Die erste Mail betrifft den nächsten vollen Zeitraum. |
| `POST /v1/me/report-subscription/send` | Sendet Ihnen die Zusammenfassung sofort, so wie sie aussehen würde. `202`; 5 pro Stunde, dann `429`. |

Dafür brauchen Sie ein angemeldetes Mitglied: Schlüssel und OAuth-Verbindungen erhalten `403 member_session_required`.

## 8. Die Startseite

`GET /v1/home` liefert die Startseite des Panels in einer Anfrage, für ein angemeldetes Mitglied und nur, was es sehen
darf: offene, nicht zugewiesene und wartende Unterhaltungen je Posteingang und wie viele davon ihre SLA-Fälligkeit
überschritten haben, die im Zeitraum geschlossenen Unterhaltungen und wie viele davon Sie geschlossen haben,
erfüllte und verfehlte SLA-Ziele gegenüber dem Vorzeitraum und je Produkt einen Eintrag mit seiner offenen Last.
`days` ist 7, 14 oder 30; `inbox_id` oder `product_inbox_id` grenzt ein. Auch die `targets` dieses Bereichs liegen bei.

## 9. MCP

Mit dem Scope `reports:read` kann ein [Assistent](mcp.md) `get_report` aufrufen; das Werkzeug nimmt
dieselben Parameter (`from` und `to` als `YYYY-MM-DD`) und antwortet mit denselben Zahlen. `group_by` nimmt einen Schlüssel oder zwei, durch Komma getrennt, auch `week_start` gibt es; die Antwort enthält `key2`, `week_start` und `targets`. Fragen Sie zum
Beispiel: „Wie schnell haben wir letzten Monat je Posteingang geantwortet, und wer hat am meisten
geschlossen?“

`get_busiest_hours` antwortet mit den Zellen von `GET /v1/reports/hours` und nimmt dieselben Filter wie `get_report`:
„Welche Stunden der Woche sind die vollsten, und wann warten die Leute am längsten?“
