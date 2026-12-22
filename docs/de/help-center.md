# Hilfecenter

Ein Hilfecenter beantwortet häufige Fragen schriftlich, dort, wo Kunden zuerst suchen: öffentliche Seiten
für Ihr Produkt mit Sammlungen und Artikeln in mehreren Sprachen. Sie sind durchsuchbar auf der Seite
selbst, auf der Startseite des [Web-Widgets](widget.md), in Ihrer [App](mobile.md) und im Antwortfeld Ihres Teams. Ein Hilfecenter
gehört zu einem Posteingang: Ein Kunde, der trotzdem Hilfe braucht, schreibt an denselben Posteingang,
und die Suchen ohne Treffer zeigen, welchen Artikel Sie als Nächstes schreiben sollten.

Die öffentlichen Seiten sind schlichtes HTML ohne Panel und ohne zwingendes JavaScript, erzeugt von Ihrem
Yuva-Server. Jeder Posteingang hat höchstens ein Hilfecenter. Die Produktdokumentation bleibt auf Ihrer
eigenen Website; das Hilfecenter enthält Support-Artikel, die in Yuva geschrieben werden.

## 1. Center anlegen und veröffentlichen

Im Panel: Hilfe in der Seitenleiste, dann am Posteingang ein Hilfecenter erstellen. Center legen Inhaber
und Admins an und ändern sie; wer Artikel veröffentlichen darf, steht unter
[Entwürfe und Veröffentlichung](#entwürfe-und-veröffentlichung).

| Einstellung (API-Feld) | Bedeutung |
|---|---|
| Name (`name`) | Bis zu 100 Zeichen. |
| Beschreibung (`description`) | Bis zu 1.000 Zeichen, auf der Startseite angezeigt. |
| Adresse (`slug`) | 3 bis 48 Zeichen: `a-z`, `0-9` und innere Bindestriche. Auf dem Server eindeutig; einige Wörter sind reserviert. |
| Sprachen (`locales`), Standard (`default_locale`) | Bis zu 20 [Sprachen](widget.md#sprachen), die das Center veröffentlicht; der Standard ist eine davon. |
| Logo (`logo_url`), Akzentfarbe (`accent_color`) | Ein `https`-Bild und eine Farbe wie `#2563eb`. |
| Website-Link (`site_url`) | Ihr Produkt, ein `http(s)`-Link. |
| Chat (`chat_channel_id`) | Ein [Chat-Kanal](widget.md), dessen Chat die Seiten unter „Brauchen Sie noch Hilfe?“ anbieten. Eine dort begonnene Unterhaltung trägt den Artikel, den der Besucher gelesen hat. |
| Analytics (`analytics_property_id`) | Eine Website von [Analytics](analytics.md), die cookielose Seitenaufrufe der öffentlichen Seiten zählt. |
| Agents dürfen veröffentlichen (`agents_may_publish`) | Standardmäßig aus. Siehe unten. |
| Nach Nein fragen, was gefehlt hat (`article_comments`) | Standardmäßig an. Siehe [Kommentare nach Nein](#kommentare-nach-nein). |
| Veröffentlicht (`published`) | Standardmäßig aus. Ein unveröffentlichtes Center antwortet allen außer Ihrem Team mit `404`; das Team sieht es im Panel in der Vorschau. |

Ändern Sie die Adresse, bleibt die alte für das Center reserviert, und jede öffentliche Adresse darunter
leitet auf die neue um.

Per API: `POST /v1/help-centers` mit `inbox_id`, `name` und `slug`, dann
`PATCH /v1/help-centers/{centerId}` mit `{"published": true}`.
`GET /v1/help-centers/{centerId}/preview` liefert eine Seite so, wie Besucher sie sehen würden, auch
solange das Center unveröffentlicht ist.

## 2. Sammlungen und Artikel

Eine *Sammlung* fasst Artikel zusammen, etwa „Abrechnung“ oder „Erste Schritte“, hat ein Symbol aus einer
festen Auswahl und höchstens eine Ebene Untersammlungen. Ein *Artikel* liegt in einer Sammlung oder in
keiner und hat eine *Übersetzung* pro Sprache. Sammlungen haben Name und Beschreibung pro Sprache; eine
ohne veröffentlichten Artikel in einer Sprache wird in dieser Sprache nicht angezeigt.

Ein Artikel wird in Markdown geschrieben: Überschriften, Listen, Tabellen, Code, Links und Bilder. Rohes
HTML wird entfernt, und Bilder bleiben nur, wenn Sie sie in Ihren Workspace hochgeladen haben. Laden Sie
im Editor hoch oder mit `POST /v1/help-centers/{centerId}/images` (dieselben Typen, Größen und dieselbe
Neukodierung wie bei [E-Mail-Bildern](designs.md#4-bilder); die Antwort enthält das einzufügende
Markdown). Ein Bild, das kein Entwurf nutzt und das kein veröffentlichter Artikel gezeigt hat, wird eine
Woche nach dem Hochladen gelöscht.

| Feld | Grenze |
|---|---|
| Titel (`title`) | 3 bis 200 Zeichen. |
| Text (`body`) | Markdown, bis zu 100.000 Zeichen. |
| Schlüsselwörter (`keywords`) | Bis zu 500 Zeichen zusätzliche Suchwörter, etwa Synonyme. |
| Adresse (`slug`) | Aus dem Titel erzeugt, änderbar. Ein falscher Slug in einer URL leitet auf den richtigen um; einen Artikel umzubenennen bricht also keinen Link. |
| Seiten (`paths`) | Bis zu 20 Seitenpfade wie `/billing/*`. Das Widget schlägt den Artikel auf diesen Seiten als besten Treffer vor. |
| Wer ihn lesen kann (`visibility`) | `public` (Standard) oder `internal`, siehe [interne Artikel](#interne-artikel). |

Ein Workspace hat höchstens `YUVA_HELP_MAX_ARTICLES` Artikel ([Konfiguration](configuration.md#hilfecenter));
darüber antwortet das Anlegen eines Artikels mit `422 hosted_limit`.

Per API, unter `/v1/help-centers/{centerId}`: `/collections`, `/articles` und `/articles/{articleId}`.
`GET /articles` filtert nach `collection_id`, `locale`, `state` und `visibility`.

## Entwürfe und Veröffentlichung

Eine Übersetzung hat einen Arbeitsentwurf und, sobald veröffentlicht, eine eingefrorene veröffentlichte
Kopie. Speichern ändert nur den Entwurf; die öffentliche Seite ändert sich, wenn Sie veröffentlichen.

- **Speichern.** Jedes Speichern trägt die `base_version`, die der Editor geladen hat. Hat dazwischen
  jemand gespeichert, wird das Speichern mit `409 version_conflict` abgelehnt, und die Antwort enthält die
  Übersetzung im aktuellen Stand; niemand überschreibt also die Arbeit eines anderen. Andere geöffnete
  Editoren erfahren, dass sich der Artikel geändert hat.
- **Veröffentlichen.** Veröffentlichen friert den Entwurf ein, rendert ihn und stellt ihn ins Web;
  Zurückziehen nimmt die Übersetzung aus dem Web und behält ihren Entwurf. Eine Übersetzung zeigt
  „nicht veröffentlichte Änderungen“, solange ihr Entwurf von der veröffentlichten Kopie abweicht.
- **Wer veröffentlichen darf.** Agents mit Zugriff auf den Posteingang schreiben Entwürfe, Sammlungen und
  Übersetzungen. Inhaber und Admins veröffentlichen außerdem, ziehen zurück, löschen veröffentlichte
  Artikel und ändern die Einstellungen des Centers. Schalten Sie Agents dürfen veröffentlichen
  (`agents_may_publish`) ein, damit auch Agents mit Zugriff auf den Posteingang veröffentlichen dürfen.
- **Assistenten und OAuth.** [MCP](mcp.md#hilfecenter-über-einen-assistenten)-Tools und OAuth-Tokens
  veröffentlichen nie, egal wie die Einstellung steht: Ein Assistent schreibt einen Entwurf, ein Mitglied
  veröffentlicht. API-Schlüssel können mit der Berechtigung `help:publish` veröffentlichen.

Per API: `PUT /v1/help-centers/{centerId}/articles/{articleId}/translations/{locale}` speichert einen
Entwurf, und `POST` auf denselben Pfad mit `/publish` oder `/unpublish` veröffentlicht oder zieht zurück.
[Webhooks](webhooks.md) senden `help.article.published`, `help.article.unpublished` und
`help.article.deleted`.

## Interne Artikel

Ein Artikel mit `visibility` `internal` ist für Ihr Team: wie eine Erstattung freigegeben wird, wen man
anruft, was man nicht verspricht. Wer den Posteingang des Centers sieht, findet ihn neben den öffentlichen,
auch solange das Center nicht veröffentlicht ist. Kunden nie: Er steht auf keiner öffentlichen Seite, in
keiner Artikelzahl einer Sammlung, keiner Suche, keinem Vorschlag und keiner Sitemap, in keinem Widget und
keiner App, und seine frühere öffentliche URL antwortet mit `404`. Als
[Artikelkarte](#artikelkarten-in-unterhaltungen) lässt er sich nicht senden.

Wählen Sie neben dem Text des Artikels unter Wer das lesen kann entweder Alle oder Nur das Team. Bei einem
veröffentlichten Artikel müssen Sie die Änderung bestätigen. Die Artikelliste kennzeichnet interne Artikel
und kann nur sie zeigen. Per API senden Sie `visibility` beim Anlegen des Artikels oder mit
`PATCH /v1/help-centers/{centerId}/articles/{articleId}` und `{"visibility": "internal"}`.

- **Wer es ändern darf.** Alle, die Artikel schreiben, solange keine Übersetzung veröffentlicht ist. Danach
  nur, wer veröffentlichen darf: Ein Agent bekommt `403 forbidden`, ein API-Schlüssel ohne `help:publish`
  `403 insufficient_scope`, ein Assistent oder OAuth-Token `403 member_session_required`.
- **Veröffentlichen.** Ein interner Artikel hat wie jeder andere einen Entwurf und eine veröffentlichte Kopie
  und wird mit demselben Recht veröffentlicht; die veröffentlichte Kopie ist für das Team. Er hat keine `url`.
- **Was gesendet wird.** Wird ein veröffentlichter Artikel intern, geht für jede veröffentlichte Übersetzung
  `help.article.unpublished` hinaus, und `help.article.published`, wenn er wieder öffentlich wird. Ereignisse
  interner Artikel tragen `visibility` und keinen Titel. Das [Audit-Log](operations.md#audit-log) hält
  jede Änderung als `help.article_visibility_changed` mit `from` und `to` fest.
- **Ihre eigene Website.** `GET /articles` und `GET /search` unter `/v1/help-centers/{centerId}` liefern
  Mitgliedern und API-Schlüsseln beide Arten. Eine darauf gebaute Website fragt mit `visibility=public`.
- **Der KI-Agent.** Hat der Posteingang einen KI-Agenten, nutzt dieser einen veröffentlichten internen Artikel nur für
  Entwürfe, die zuerst ein Mitglied liest; der Entwurf sagt, dass er Inhalte nur für das Team nutzt. Im
  Panel steht die Wahl in den Details des Artikels unter „KI-Agent“: „Verwenden“, „Nicht verwenden“ und, bei einem
  internen Artikel, „Kunden sagen“. Über die API: Mit `PATCH` und
  `{"ai_use": "answers"}` darf der Agent auch Kunden sagen, was im Artikel steht, nie mit einem Link darauf; mit
  `{"ai_use": "never"}` nutzt er einen Artikel gar nicht, ob öffentlich oder intern. Dafür braucht es auch bei einem
  Entwurf das Recht zu veröffentlichen; ein Assistent oder OAuth-Token kann es nicht. Ein Artikel, der intern
  wird, verliert die Markierung `answers`. Das Audit-Log hält `help.article_ai_use_changed` fest.
  Siehe [KI-Agent](ai-agent.md).
- **Bilder** eines internen Artikels haben Adressen, die niemand erraten kann; wer die Adresse hat, kann das
  Bild aber öffnen.

## Sprachen und Übersetzungen

Ein Center veröffentlicht die Sprachen in `locales`; Artikel und Sammlungen werden nur in ihnen
geschrieben (sonst `400 locale_not_offered`). Yuva betreibt kein Übersetzungsmodell: Eine Übersetzung ist
Text, den Sie oder Ihr Team schreiben. Der Editor zeigt den Text der Standardsprache neben dem, den Sie
übersetzen, markiert Übersetzungen, die älter als der Standard sind, und listet die fehlenden auf.

Die öffentlichen Seiten folgen der Sprache in ihrer Adresse (`/en/…`, `/de/…`); Yuva leitet nicht nach der
Sprache des Browsers um. Jede Seite führt für Suchmaschinen ihre weiteren veröffentlichten Sprachen auf.
Die Wörter der Seite selbst (Suche, „War das hilfreich?“) gibt es in den [47 Sprachen](widget.md#sprachen) des
Widgets: `zh` zeigt vereinfachtes und `zh-TW` traditionelles Chinesisch, `pt` brasilianisches Portugiesisch,
`no` und `nn` Norwegisch (Bokmål), eine andere Region ihre Basissprache und jede andere Sprache Englisch.
Arabisch, Hebräisch, Persisch, Urdu und andere linksläufige Sprachen werden von rechts nach links gesetzt,
auch wenn die Wörter der Seite englisch sind. Der Chat auf der Seite nutzt die Sprache der Seite. Das Widget wählt die Sprache des Besuchers aus der Liste des Centers (erst
exakt, dann die Basissprache, sonst den Standard) und zeigt einen Artikel ohne Übersetzung in der
Standardsprache.

## Revisionen

Jede Übersetzung behält ihre letzten 50 Revisionen: einen gespeicherten Entwurf (höchstens alle
10 Minuten pro Autor), jede Veröffentlichung und jede Wiederherstellung. Öffnen Sie den Verlauf einer
Übersetzung und stellen Sie eine Revision im Entwurf wieder her; veröffentlicht wird sie erst, wenn Sie
veröffentlichen. Per API: `GET …/translations/{locale}/revisions` und
`POST …/revisions/{revisionId}/restore`.

## Öffentliche Seiten

Jedes veröffentlichte Center liegt auf Ihrem Server unter `/help/{slug}` oder unter
`<YUVA_HELP_URL>/{slug}`. Darunter:

| Adresse | Seite |
|---|---|
| `/{locale}/` | Startseite: Suche, Sammlungen und beliebte Artikel. |
| `/{locale}/collections/{number}-{slug}` | Eine Sammlung mit ihren Untersammlungen und Artikeln. |
| `/{locale}/articles/{number}-{slug}` | Ein Artikel mit Inhaltsverzeichnis, verwandten Artikeln und „War das hilfreich?“. |
| `/{locale}/search?q=` | Suchergebnisse. |
| `/sitemap.xml` | Alle veröffentlichten Seiten, für Suchmaschinen. |

„War das hilfreich?“ funktioniert ohne JavaScript: Die Schaltflächen Ja und Nein senden ein Formular an
`/{locale}/articles/{number}-{slug}/helpful`, und die Seite kommt mit `?thanks=up` oder `?thanks=down`
zurück und zeigt eine Dankeszeile und eine Schaltfläche, um die Antwort zu ändern. Ein Skript sendet ein
Ja wenn möglich an Ort und Stelle. Seiten werden eine Minute zwischengespeichert und tragen einen
kanonischen Link, Alternativen für jede Sprache, Open-Graph-Tags und strukturierte Daten. Öffentliche
Seiten beantworten 120 Anfragen pro Minute und Adresse.

`YUVA_HELP_URL` ist ein Ursprung, den Sie auf den Server zeigen lassen, etwa `https://help.example.com`.
Setzen Sie ihn in der [Konfiguration](configuration.md#hilfecenter); die Center liegen dann unter
`<Ursprung>/{slug}`, und der Ursprung muss sich von `YUVA_PUBLIC_URL` unterscheiden. Ein Center kann
auch eine eigene Domain haben, etwa `help.example.com`: Fügen Sie sie in den Einstellungen des Centers hinzu,
legen Sie die dort gezeigten CNAME- und TXT-Einträge an, und sobald sie bestätigt sind, antwortet das Center
unter `/` auf dieser Domain (die Servereinstellung ist `YUVA_STATUS_DOMAINS` in der
[Konfiguration](configuration.md)). `YUVA_HELP=off` entfernt Hilfecenter ganz: Ihre Pfade antworten mit
`404`.

### Kommentare nach Nein

Wer mit Nein antwortet, wird gefragt, was gefehlt hat. Das Nein zählt, ob jemand etwas schreibt oder
nicht, und das Formular funktioniert ohne JavaScript.

- **Was Leser sehen.** Ein Textfeld für bis zu 2.000 Zeichen und, wenn der Posteingang einen
  sendefähigen E-Mail-Kanal hat, ein Feld für die E-Mail-Adresse. Nach dem Senden: „Vielen Dank. Das Team
  liest Ihre Nachricht.“
- **Wo es ankommt.** Im Posteingang des Centers als [Feedback](webhooks.md) der Kategorie `other` mit der
  Bewertung `down`, über den `api`-Kanal des Posteingangs. Der Betreff ist der Titel des Artikels, und
  `feedback.article` enthält `id`, `number`, `title`, `locale` und `url` des Artikels. Automatisierungen,
  Zuweisung und Benachrichtigungen behandeln es wie anderes Feedback. Im Panel verweist die Unterhaltung auf
  den Artikel, und die Zahl unter Kommentare im Bericht und neben dem Artikel öffnet seine Kommentare im
  Posteingang.
- **Antworten.** Jeder Kommentar kommt von einem neuen Kontakt. Eine eingegebene Adresse bekommt zuerst
  eine Bestätigungsmail und wird nie einem vorhandenen Kontakt zugeordnet; Ihre Antworten gehen per E-Mail
  hinaus, sobald sie bestätigt ist, auch die zuvor geschriebenen. Eine Adresse, die einer Ihrer Kontakte
  schon hat, bekommt keine Bestätigungsmail: `feedback.allow_email` ist `false`, und Ihre Antworten auf
  diesen Kommentar gehen nicht per E-Mail hinaus. Ohne Adresse ist keine Antwort möglich.
- **Grenzen.** Pro Stunde 5 Kommentare je Adresse, 30 je Netzwerk und Center, 300 je Center.
- **Abschalten.** Mit Nach Nein fragen, was gefehlt hat in den Einstellungen des Centers oder mit `PATCH /v1/help-centers/{centerId}` und
  `{"article_comments": false}`. Ja und Nein bleiben.

Das Formular geht an `/{locale}/articles/{number}-{slug}/comment`. Auf eigenen Seiten senden Sie
`help_article_id` mit `POST /client/v1/feedback` (eine ID, die kein veröffentlichter Artikel des Centers
des Posteingangs ist, wird verworfen) oder von Ihrem Server mit `POST /v1/feedback` (dann lautet die Antwort
`400 validation_failed`). `GET /v1/conversations?help_article_id=` listet die Kommentare eines Artikels und
die von ihm aus begonnenen Unterhaltungen; mit `kind=feedback` nur die Kommentare.

## Suche und Bericht

Panel, Widget, öffentliche Seiten und Assistenten teilen sich eine Volltextsuche pro Sprache. Alle Wörter
müssen passen, und das letzte passt als Präfix, sodass Ergebnisse schon beim Tippen erscheinen; hat kein
Artikel alle Wörter, werden Artikel mit einigen davon gezeigt. Der Titel wiegt am meisten, dann die
Schlüsselwörter, dann der Text. Suchen von Mitgliedern im Panel werden nicht gezählt,
ebenso wenig die [Artikelvorschläge](widget.md#was-besucher-sehen) des Widgets, während ein Besucher schreibt.

Der Bericht (Hilfe → das Center → Bericht oder `GET /v1/help-centers/{centerId}/report?days=7|30|90`)
zeigt für die letzten 7, 30 oder 90 Tage:

- die meistgesehenen Artikel, den Anteil von Ja gegenüber Nein, Unterhaltungen, die von einem Artikel
  ausgingen, Kommentare nach Nein und wie oft er als Karte gesendet wurde;
- Suchen und die Suchen ohne Treffer, häufigste zuerst: die nächsten Artikel, die zu schreiben sind;
- die Artikel mit den meisten Nein-Antworten: die, die zu verbessern sind.

Die Zähler speichern keine Besucherdaten. Aufrufe sind ungefähr: einer pro Adresse, Artikel und Stunde,
und Seiten, die ein CDN auslieferte, werden nicht gesehen. Suchen, die wie eine E-Mail-Adresse, eine URL
oder eine Zahl aussehen, werden als `(scrubbed)` gezählt.

## Im Web-Widget

Hat der Posteingang ein veröffentlichtes Center, bekommt die Startseite des
[Widgets](widget.md#was-besucher-sehen) ein Suchfeld und eine Hilfecenter-App. Sie zeigt die besten
Treffer für die Seite, auf der der Besucher ist (aus den `paths` der Artikel), die beliebten Artikel und
die Sammlungen, öffnet Artikel im Panel und fragt „War das hilfreich?“. Eine Schaltfläche am Ende beginnt
eine Unterhaltung. Schreibt der Besucher nach dem Lesen eines Artikels, hält die Unterhaltung ihn als
`help_article_id` fest, und Ihr Team sieht, welchen Artikel der Kunde zuerst gelesen hat. Die ID wird nur
für einen veröffentlichten, öffentlichen Artikel des Centers des Posteingangs behalten.

Nach Nein wird der Besucher gefragt: „Was hat gefehlt?“ Es gibt ein Textfeld für bis zu 2.000 Zeichen und, wenn weder sein
Konto noch eine frühere Nachricht eine E-Mail-Adresse enthält, ein Feld dafür. Die Antwort kommt an wie unter
[Kommentare nach Nein](#kommentare-nach-nein) beschrieben, mit diesen Unterschieden: Sie kommt vom eigenen Kontakt des
Besuchers über den Chat-Kanal, der Besucher findet sie unter seinen Nachrichten und liest Ihre Antworten dort, und es gelten
die Grenzen für Feedback im Widget. Schlägt das Senden fehl, bleibt der Text stehen. Das Formular ist ausgeblendet, solange
die Kommentare des Centers aus sind, und wenn der Kanal anonyme Besucher ablehnt und niemand angemeldet ist.

Für eine eigene Oberfläche nutzen die [shadcn-Komponenten](https://useyuva.com/shadcn) `yuva-help`,
`yuva-help-search`, `yuva-help-article` und die Hooks in `use-yuva-help` dieselben Endpunkte
`/client/v1/channels/{channel_key}/help` wie der [Headless-Client](headless.md). `yuva-help-article` zeigt nach Nein dasselbe
Formular, und `useYuvaHelpArticle` gibt es als `comment` zurück, wenn Sie übergeben, was `useYuvaHelp` geliefert hat.

## In Ihrer App

Die [SDKs für iOS und Android](mobile.md#views) zeigen über den Unterhaltungen eine Zeile „Hilfecenter“, wenn der Posteingang ein
veröffentlichtes Center hat, und `YuvaHelpView` öffnet es an jeder Stelle Ihrer App. Suche, beliebte Artikel,
Sammlungen und die Frage, ob ein Artikel hilfreich war, sind dieselben wie im Widget; beste Treffer gibt es nicht,
weil eine App keine Seitenpfade hat. Wer unter einem Artikel schreibt, dessen Unterhaltung hält ihn als
`help_article_id` fest.

## Artikelkarten in Unterhaltungen

In einer Unterhaltung findet die Schaltfläche für Textbausteine, Makros und Hilfeartikel im Antwortfeld
(`;`, oder `H` nur für Artikel) veröffentlichte Artikel. Wählen Sie bis zu drei und senden Sie: Der Kunde bekommt eine Karte mit Titel und Auszug in seiner
Sprache (die des Kontakts, sonst die des Posteingangs, sonst die Standardsprache des Centers). Im Chat
öffnet die Karte den Artikel im Widget oder in Ihrer App; per E-Mail steht im Textteil „Titel - URL“ und im HTML-Teil ein
Block mit Link, ohne Tracking. Per API nimmt `POST /v1/conversations/{id}/messages` mit `article_ids` bis
zu 3 veröffentlichte Artikel des Centers des Posteingangs. Ziehen Sie einen Artikel später zurück, bleiben
alte Nachrichten lesbar, und der Link zeigt die Nicht-gefunden-Seite des Centers.

Ein [interner Artikel](#interne-artikel) ist in dieser Liste als Intern gekennzeichnet. Wenn Sie ihn wählen,
öffnet er sich zum Lesen, und Text einfügen kopiert sein Markdown in die Antwort, wo Sie es bearbeiten
können. Als Karte lässt er sich nicht senden: `400 validation_failed`, `article_ids: {id}
is internal and cannot be sent to a customer`. Ein Entwurf oder eine geplante Antwort, deren Artikel
inzwischen intern ist, wird ebenso abgelehnt; die geplante wird mit diesem Fehler wieder zum Entwurf.
Schreiben Sie die Antwort ohne die Karte neu.

## Import aus Zendesk oder Help Scout

Holen Sie ein vorhandenes Help-Center als Entwürfe in dieses. Nichts wird veröffentlicht, die Quelle
wird nur gelesen.

- **Zendesk Guide.** Nutzen Sie eine angemeldete Zendesk-Migration (Zu Yuva umziehen); ihre
  Nur-Lese-Anmeldung wird wiederverwendet, es wird keine neue Berechtigung verlangt. Kategorien
  werden Sammlungen, Abschnitte deren Untersammlungen (ein Abschnitt in einem Abschnitt wird
  `Eltern / Kind`). Jeder Artikel kommt mit allen Übersetzungen in Sprachen, die das Center anbietet;
  andere Sprachen werden als übersprungen aufgeführt – ergänzen Sie die Sprache im Center und
  importieren Sie erneut.
- **Help Scout Docs.** Legen Sie in Help Scout einen Docs-API-Schlüssel an (Your Profile, API Keys)
  und geben Sie ihn dem Import; Yuva hält ihn versiegelt, bis der Import endet. Sammlungen werden
  Sammlungen, Kategorien Untersammlungen. Docs-Sites haben keine Sprachen: Wählen Sie die Sprache der
  Artikel.
- **Was unterwegs geschieht.** Artikel-HTML wird Markdown. Bilder werden geladen, als Bilder des
  Centers gespeichert und umgeschrieben; ein nicht ladbares bleibt ein Link. Links zwischen
  importierten Artikeln zeigen auf die neuen Seiten.
- **Eingeschränkte Artikel.** Ein Zendesk-Artikel, den nur ein Benutzersegment lesen darf, und ein
  Artikel einer privaten Help-Scout-Docs-Sammlung werden als [interne Artikel](#interne-artikel)
  angelegt, sodass das Veröffentlichen aller Entwürfe sie nicht ins Web stellt. Der Import zählt sie.
- **Erneut ausführen.** Ein früher importierter Artikel aktualisiert seinen Entwurf und wird nie
  verdoppelt. Ein Entwurf, den Sie seitdem in Yuva bearbeitet haben, bleibt erhalten, außer Sie
  wählen Überschreiben. Wer einen Artikel lesen kann, bleibt so, wie Sie es eingestellt haben, auch wenn
  sich die Quelle später ändert.
- **Weiterleitungen.** Der Import listet jede alte URL mit der neuen (als CSV herunterladbar). Die
  Weiterleitung unter der alten Adresse einzurichten ist Ihre Sache; die neue URL antwortet `404`,
  bis Sie den Artikel veröffentlichen. Interne Artikel fehlen in der Liste.

Starten Sie ihn mit `POST /v1/help-centers/{id}/imports` (Berechtigung `help:write`); ein Assistent
kann einen Zendesk-Import starten und mit den Tools `import_help_articles` und `get_help_import`
verfolgen.

## API

Alles liegt unter `/v1/help-centers` und trägt in der [API-Referenz](headless.md) das Tag `help`.

| Berechtigung | Erlaubt |
|---|---|
| `help:read` | Center, Sammlungen, Artikel mit Entwürfen und Revisionen, Suche, Bericht. Wird Schlüsseln gegeben, die ohne benannte Berechtigungen angelegt werden. |
| `help:write` | Sammlungen und Artikel anlegen und ändern, Entwürfe speichern, Bilder hochladen. Wird Schlüsseln gegeben, die ohne benannte Berechtigungen angelegt werden. |
| `help:publish` | Veröffentlichen, zurückziehen und (mit `help:write`) veröffentlichte Artikel löschen oder ändern, wer sie lesen kann. In keiner Berechtigung enthalten: Nennen Sie sie ausdrücklich. |

Ein auf Posteingänge beschränkter Schlüssel sieht nur die Center dieser Posteingänge; jedes andere Center
antwortet mit `404`. Bestehende Schlüssel erhalten keine dieser Berechtigungen.
