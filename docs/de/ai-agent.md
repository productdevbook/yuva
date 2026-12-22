# KI-Agent

Der KI-Agent beantwortet Kundenfragen aus Ihrem Hilfecenter und Ihren eigenen Texten oder schreibt Entwürfe, die Ihr Team
sendet. Er läuft mit Ihrem eigenen API-Schlüssel auf Claude oder OpenAI: Yuva liefert kein Modell, den Anbieter bezahlen
Sie.

Die Funktion ist neu, und die Qualität der Antworten wurde noch nicht mit echten Modellen getestet. Beginnen Sie mit
Entwürfen.

## 1. Claude oder OpenAI verbinden

Ein Inhaber oder Admin, im Panel angemeldet:

1. Erstellt einen normalen API-Schlüssel bei [Claude](https://platform.claude.com/settings/keys) oder
   [OpenAI](https://platform.openai.com/api-keys). Admin-Schlüssel werden abgelehnt.
2. Öffnet Einstellungen › KI-Agent, wählt den Anbieter, fügt den Schlüssel ein und wählt Verbinden. Ein Schlüssel für
   eine ganze Claude-Organisation verlangt zusätzlich die Claude-Workspace-ID. Bei OpenAI lässt sich die Region wählen
   (Weltweit, Vereinigte Staaten, Europäische Union; die letzten beiden kosten 10 % mehr und brauchen den Schlüssel
   eines Projekts für diese Region).
3. Legt das Monatsbudget fest (anfangs 10 US-Dollar).

Der Schlüssel wird zuerst geprüft, verschlüsselt gespeichert und nie wieder angezeigt. Ein Workspace hat eine Verbindung.
„Verbindung testen“ prüft ihn erneut; „Schlüssel entfernen“ löscht ihn und das Budget, schaltet alle Kanäle aus und
übergibt laufende Unterhaltungen an das Team. Einstellungen und Texte der Agenten bleiben.

## 2. Wissen geben

Jedes Support-Postfach hat einen eigenen Agenten, der nur aus dem Wissen dieses Postfachs antwortet. Eingerichtet wird er
unter Einstellungen › KI-Agent › Postfach. Neben Einstellungen gibt es drei Reiter: Wissen, Ausprobieren und
Gespeicherte Fragen.

| Quelle | Darf Kunden gesagt werden |
|---|---|
| Veröffentlichte Artikel des [Hilfecenters](help-center.md), alle Sprachen | Ja |
| Veröffentlichte interne Artikel | Nur wenn Sie beim Artikel „Kunden sagen“ wählen; sonst nur in Entwürfen |
| Selbst geschriebene Texte (Titel ab 3 Zeichen, bis 100.000 Zeichen) | Sie wählen je Text |
| Dateien: PDF, Word (.docx), Markdown, reiner Text, HTML | Sie wählen je Datei |

Jeder Artikel hat die Wahl „KI-Agent“: Verwenden, Nicht verwenden oder, bei einem internen Artikel, Kunden sagen. Beim
Hinzufügen eines Textes oder einer Datei wählen Sie „Darf Kunden gesagt werden“ oder „Nur Team“; letzteres wird nur in
Entwürfen verwendet. Schreiben Sie keine Geheimnisse in etwas, das Kunden gesagt werden darf: Der Agent kann es
wiederholen. Unveröffentlichte Artikel, Notizen, andere Unterhaltungen, gespeicherte Antworten, Kontakte und Websites
werden nie verwendet.

Dateien haben höchstens 10 MiB, 100 PDF-Seiten und 400.000 Zeichen. Geschützte, leere und unlesbare Dateien werden
abgelehnt. Tabellen, Folien und Bilder werden nicht unterstützt. Die Datei selbst wird nie an Kunden gesendet.

**PDFs** liest Ihr Anbieter, das kostet Geld: Das Panel zeigt die erwarteten Kosten und wartet auf Ihre Bestätigung. Ein
Modell kann einen Preis oder ein Datum falsch lesen. Deshalb wird ein PDF, das Kunden gesagt werden darf, nur in
Entwürfen verwendet, bis ein Inhaber oder Admin den Text mit dem Original verglichen und „Der Text stimmt“ gewählt hat.
Eine fehlgeschlagene Datei zeigt den Grund und kann erneut versucht werden.

**Ausprobieren** beantwortet eine Frage oder eine echte Unterhaltung, ohne etwas zu senden oder zu speichern (die Kosten
zählen zum Budget). **Gespeicherte Fragen** halten fest, was Sie erwarten, höchstens 200 je Postfach; führen Sie sie nach
einer Änderung erneut aus und sehen Sie, was anders ausfällt.

## 3. Festlegen, was er tut

In der Karte Kanäle des Agenten hat jeder Chat-, App- und E-Mail-Kanal einen Modus, je einen für die Geschäftszeiten
und für die Zeit, wenn geschlossen ist.

| Modus | Wirkung |
|---|---|
| Aus | Es wird nichts geschrieben und nichts geht an den Anbieter. |
| Entwürfe | Zu jeder wartenden Kundennachricht entsteht ein Entwurf. Ein Mitglied sendet, bearbeitet oder verwirft ihn; Kunden sehen nichts vom Agenten. |
| Automatisch | Der Agent antwortet selbst und übergibt an das Team, wenn er unsicher ist oder der Kunde nach einer Person fragt. |

API-Kanäle können ebenfalls Entwürfe und Automatisch nutzen, über `PUT /v1/channels/{channelId}/ai`. Mail-Postfächer und
persönliche Postfächer haben keinen Agenten. Für Automatisch braucht es einen funktionierenden Schlüssel und mindestens
einen Text, der Kunden gesagt werden darf. [Entwurf mit KI](#entwürfe) im Antwortfeld funktioniert in jedem Modus.

### Sprachen

Noch keine Sprache hat mit irgendeinem Modell einen Test bestanden. Deshalb schreibt der Agent bei Automatisch einen
Entwurf und übergibt jede Unterhaltung an das Team, es sei denn, Sie haken im Dialog beim Einschalten „Auch in anderen
Sprachen antworten“ an. Dann antwortet er in der Sprache des Kunden, was wir nicht getestet haben.

### Wann und was er schreibt

Bei Automatisch beantwortet der Agent einen neuen Kunden, solange niemand zugewiesen ist und seit dem letzten Schließen
niemand aus dem Team geantwortet hat. Die erste Antwort beginnt mit „Ich bin der KI-Agent von {Postfach}. Sie können
jederzeit nach einer Person fragen.“ Kunden sehen den von Ihnen gewählten Namen mit dem Zusatz „KI“. Bis zu 3
öffentliche Artikel erscheinen als Karten. Während er antwortet, wird niemand benachrichtigt oder zugewiesen; nach jeder
Antwort ist die Unterhaltung `pending`. Er schließt nie eine Unterhaltung.

Er schweigt bei Spam, blockierten Kontakten, Papierkorb, importiertem Verlauf, Feedback, automatischen Mails,
Weiterleitungen und Nachrichten ohne Text und, wenn Sie danach fragen, ohne Zustimmung.

### E-Mail

Automatisch beantwortet er eine Mail nur, wenn alles Folgende zutrifft; sonst entsteht ein Entwurf:

- der Absender hat DMARC bestanden, und die Mail stammt von einer Person, nicht von einer Liste oder einem Automaten
- sie ging nur an diesen Kanal, ohne weitere Empfänger und ohne abweichendes Reply-To
- der Absender ist der Kontakt, und sonst ist niemand an der Unterhaltung beteiligt
- keine Regel hat schon geantwortet, und seit dem letzten Schließen hat niemand aus dem Team oder mit einem API-Schlüssel
  geschrieben

Ein Kontakt erhält höchstens eine automatische Antwort oder Regelantwort pro Stunde und höchstens 3 Antworten in einer
Unterhaltung. Jede Mail endet mit „Von einem KI-Agenten geschrieben. Antworten Sie, dass Sie eine Person wünschen, dann
meldet sich das Team.“ Die automatische Begrüßung des Kanals wartet und wird nur gesendet, wenn der Agent die Mail
unbeantwortet lässt. Eine Mail, die nur grüßt oder dankt, erhält keinen KI-Text; das Team wird benachrichtigt.

## Entwürfe

„Entwurf mit KI“ im Antwortfeld schreibt eine Antwort auf die letzte Kundennachricht. Ein Entwurf zeigt seine Quellen
und markiert Inhalte nur für das Team. Wenn Sie ihn senden, ist die Nachricht Ihre: Sie geht unter Ihrem Namen, nicht als
KI. Schlüssel und Assistenten können einen KI-Entwurf nur senden, wenn [Bots dürfen senden](headless.md#bots-may-send) an
ist. Eine neuere Kundennachricht ersetzt einen unbearbeiteten Entwurf; wird eine Quelle zurückgezogen, wird er verworfen.

## Übergabe und Übernehmen

Der Agent übergibt, wenn der Kunde nach einer Person fragt (in Worten oder mit „Mit einer Person sprechen“), wenn das
Wissen keine Antwort gibt, wenn ein Konto oder eine Handlung nötig ist, wenn Ihre Anweisungen es sagen, wenn er unsicher
ist, wenn er in der Sprache nicht antwortet, bei einer Datei ohne Text, bei einem Limit, bei einem Fehler des Anbieters,
wenn das Budget verbraucht ist oder wenn er abgeschaltet wird.

Der Kunde liest „Ich habe das an das Team weitergegeben. Hier antwortet Ihnen ein Mensch.“ (je Sprache Ihr eigener Text,
wenn Sie einen schreiben), das Team wird benachrichtigt, die [Zuweisung](assignment.md) wählt ein Mitglied und der Agent
schreibt eine interne Zusammenfassung. Er bleibt draußen, bis die Unterhaltung geschlossen ist.

Ein Mitglied stoppt den Agenten jederzeit mit „Übernehmen“ oder indem es antwortet. Im Posteingang listet die Ansicht
„KI-Agent“ die Unterhaltungen, die er gerade beantwortet. „Warum diese Antwort“ an einer KI-Nachricht zeigt Quellen,
Modell und Kosten und lässt Sie sie als falsch markieren.

## Datenschutz und Zustimmung

Was unter Ihrem eigenen Konto an den Anbieter geht:

- die letzten Nachrichten der Unterhaltung, an der der Agent arbeitet (höchstens 12)
- Ihre Anweisungen, Name und Beschreibung des Postfachs sowie die Artikel und Texte, aus denen er antwortet
- die Seiten eines PDFs, das gelesen wird

Name, Adresse, eigene Felder, Notizen, Labels, andere Unterhaltungen und die vom Kunden gesendeten Dateien bleiben in
Yuva. E-Mail-Adressen, Kartennummern und IBANs in Nachrichten werden maskiert. Lesen Sie, was Ihr Anbieter aufbewahrt:
[Claude: API und Datenaufbewahrung](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention),
[Claude: wie lange Daten gespeichert werden](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data),
[OpenAI: Ihre Daten](https://developers.openai.com/api/docs/guides/your-data). Gelesen am 2026-12-22: Keiner trainiert
standardmäßig mit API-Daten; OpenAI bewahrt Missbrauchsprotokolle bis zu 30 Tage auf; die Seiten von Claude sagen sowohl
„standardmäßig nicht gespeichert“ als auch „innerhalb von 30 Tagen gelöscht“, daher versprechen wir keines von beiden.

**Kunden zuerst fragen** (in den Einstellungen des Agenten) lässt das Chat-Widget und die mobilen SDKs vor der ersten
Nachricht fragen: „KI-Agenten fragen“ oder „Mit einer Person sprechen“. Ohne Zustimmung geht nichts an den Anbieter,
auch keine Entwürfe. Per E-Mail kann niemand zustimmen, E-Mail bekommt dann keine KI. Fügen Sie dort den Link zu Ihrer
Datenschutzseite ein; Kunden sehen ihn neben „Zuerst antwortet ein KI-Agent.“

Ein Absatz, den Sie für Ihre Datenschutzseite anpassen können. Er ist keine Rechtsberatung:

> Unseren Support-Chat beantwortet zuerst ein KI-Agent. Ihre Nachrichten werden an {Anbieter} gesendet, um die Antwort zu
> schreiben. Senden Sie keine Passwörter oder Kartennummern. Sie können jederzeit nach einer Person fragen.

## Kosten und Budget

Den Anbieter bezahlen Sie. Die aktuellen Zahlen zeigt das Panel: die erwartete Spanne für 1.000 Unterhaltungen bei der
Modellwahl (Sparsam oder Stärker), nach 50 Antworten Ihren gemessenen Durchschnitt, die Kosten jeder Antwort und die
Monatssumme. Das ist Yuvas Rechnung nach Listenpreisen; es zählt die Rechnung des Anbieters.

Die folgenden Zahlen sind eine Schätzung vom 2026-12-22, für drei Antworten je Unterhaltung. „Warm“ heißt, alle drei
folgen kurz aufeinander, „kalt“ (wie bei E-Mail), dass nicht. „Suche“ sucht Abschnitte; „ganz“ schickt das gesamte Wissen
mit jeder Antwort.

| Modell und Wissen | Erste Antwort | Nächste, warm | 1.000 Unterhaltungen | Auf Türkisch |
|---|---|---|---|---|
| Sparsam, Suche | $0,0016 | $0,0009 | $4 bis $5 | $5 bis $6 |
| Sparsam, ganz, 20.000 Tokens | $0,0031 | $0,0007 | $5 bis $9 | $6 bis $12 |
| Sparsam, ganz, 30.000 Tokens | $0,0044 | $0,0008 | $6 bis $13 | $8 bis $17 |
| `gpt-6.1-terra`, Suche | $0,0070 | $0,0050 | $17 bis $21 | $22 bis $27 |
| `gpt-6.1-terra`, ganz, 3.000 Tokens | $0,0076 | $0,0026 | $13 bis $23 | $17 bis $30 |
| `claude-sonnet-5-6`, Suche | $0,016 | $0,013 | $41 bis $48 | $51 bis $60 |
| `claude-sonnet-5-6`, ganz, 3.000 Tokens | $0,018 | $0,008 | $34 bis $54 | $41 bis $67 |

Sparsam ist `claude-haiku-5-5` oder `gpt-6-luna`. Deutscher Text kostet etwa das 1,15-Fache von Englisch, türkischer
etwa das 1,3-Fache.

Das Budget gilt je Kalendermonat in UTC, von 1 bis 10.000 Dollar. Keine Anfrage startet, die es überschreiten könnte. Bei
80 % erhalten Inhaber und Admins eine Mail; bei 100 % steht alles still, auch Entwürfe und das Lesen von Dateien, und
laufende Unterhaltungen gehen an das Team. Nachrichten von Kunden dürfen an einem Tag (UTC) ein Fünftel des Budgets
verbrauchen; was Mitglieder starten, zählt nicht zu diesem Anteil.

## Bericht

Berichte › KI-Agent zeigt beantwortete Unterhaltungen, Übergaben nach Grund, ohne Menschen geschlossene, was aus den
Entwürfen wurde, Bewertungen neben denen des Teams, als falsch markierte Antworten und für Inhaber und Admins die Kosten.
„Fragen ohne Antwort“ listet diese, mit „Fehlende Antwort schreiben“. Die API ist `GET /v1/ai/report`, bis 13 Monate.

## Limits

| Limit | Wert |
|---|---|
| Antworten und Entwürfe für einen Kontakt | 30 in 24 Stunden |
| Aus einem Netz, nicht angemeldet | 60 pro Stunde |
| Je E-Mail-Kanal | 120 pro Stunde |
| KI-Antworten in einer Unterhaltung seit dem letzten Schließen | 10 |
| Längste gelesene Nachricht | 2.000 Zeichen; eine Mail, die nicht passt, wird übergeben |
| Anweisungen | 4.000 Zeichen |
| Name des Agenten, Übergabetext | 40 und 500 Zeichen |
| Texte und Dateien je Postfach | 200, bei offener Registrierung 50 ([`YUVA_AI_MAX_DOCUMENTS`](configuration.md#ki-agent)) |

Fällt der Anbieter aus oder lehnt er Schlüssel oder Konto ab, übergibt der Agent; Inhaber und Admins erhalten eine Mail
und einen Hinweis im Panel.

## Was er nicht tut

Er führt keine Aktionen aus und hat keinen Zugriff auf Konten, Bestellungen oder andere Systeme. Er liest keine Bilder
oder Dateien, die Kunden senden, durchsucht keine Website, arbeitet nicht in Mail-Postfächern oder persönlichen
Postfächern und übersetzt nichts. Er ist nicht der Webhook-Bot aus [Headless](headless.md#ein-bot-der-antworten-entwirft):
Der ist Ihr Code, und was er senden darf, entscheidet [Bots dürfen senden](headless.md#bots-may-send). Der KI-Agent ist
Teil von Yuva und wird je Kanal eingeschaltet, unabhängig von dieser Einstellung.

## Für Server und API

- Servereinstellungen: [`YUVA_AI`, `YUVA_AI_STUB`, `YUVA_AI_MAX_DOCUMENTS`](configuration.md#ki-agent).
- Regeln: der Auslöser `ai_handed_over` und die Bedingung `ai_state` ([Automatisierung](automation.md)).
- Webhook `conversation.ai_handed_over` ([Webhooks](webhooks.md#ereignisse)).
- Importe: alte Nachrichten mit `reopen: false` senden, damit sie nie beantwortet werden ([Headless](headless.md#die-nachricht-eines-kunden-senden)).
- Assistenten: vier [MCP-Werkzeuge](mcp.md#tools).
- Eigene Chat-Oberfläche: [Kontakt-API](headless.md#ihre-eigene-chat-oberfläche).
- Alle Endpunkte: [openapi.yaml](../../openapi/openapi.yaml) (`/v1/ai`, `/v1/inboxes/{inboxId}/ai`).
