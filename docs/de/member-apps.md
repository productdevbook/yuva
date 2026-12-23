# Mitglieds-Apps

Yuva hat iOS- und Android-Apps, in denen Mitglieder Unterhaltungen auf useyuva.com oder auf einem eigenen
Yuva-Server lesen und beantworten; am Server ist nichts einzurichten. Diese Seite ist für alle, die die Apps
nutzen, und für die, die den Server betreiben.

Die Apps sind nicht im App Store oder bei Google Play; vorerst [bauen Sie sie selbst](#die-app-selbst-bauen).

## Verbinden

Sie brauchen iOS oder iPadOS 27 oder Android 16 oder neuer und eine Serveradresse, die mit `https://` beginnt.
Die Apps gibt es auf Englisch, Türkisch und Deutsch.

1. Öffnen Sie die App und wählen Sie **useyuva.com** oder **Eigener Server**. Beim eigenen Server geben Sie die
   Adresse ein, unter der Sie Yuva im Browser öffnen, etwa `support.example.com`, und fahren fort.
2. Die Anmeldeseite des Servers öffnet sich im Browser. Melden Sie sich wie im Panel an: E-Mail-Code,
   Passkey oder Single Sign-on.
3. Wählen Sie den Arbeitsbereich und drücken Sie **Anmelden**. Fahren Sie nur fort, wenn Sie diese Anmeldung
   gerade selbst auf diesem Telefon begonnen haben: Die Seite nennt das Gerät, weil sich eine andere App als
   die von Yuva ausgeben kann.

Zu jeder neuen Anmeldung bekommen Sie eine E-Mail. Die App handelt als Sie, mit Ihrer Rolle und Ihren
Posteingängen. Sie bleibt angemeldet, solange Sie sie benutzen: Nach 90 Tagen ohne Nutzung oder 30 Tage nach
einer Anmeldung per Single Sign-on melden Sie sich erneut an.

Meldet die App, dass der Server sie nicht akzeptiert, muss der Administrator Yuva aktualisieren oder
[Mitglieds-Apps einschalten](#apps-oder-benachrichtigungen-ausschalten).

## Mehrere Arbeitsbereiche

Jede Anmeldung ist ein Arbeitsbereich. Unter **Arbeitsbereiche** fügt **Arbeitsbereich hinzufügen** einen
weiteren auf demselben Server hinzu und **Server hinzufügen** einen auf einem anderen. Die Liste zeigt die
ungelesenen Unterhaltungen jedes Arbeitsbereichs, und eine Benachrichtigung öffnet sich in ihrem eigenen.
**Abmelden** steht in den Einstellungen eines Arbeitsbereichs und lässt die anderen angemeldet.

Zwei Mitglieder eines Arbeitsbereichs können auf einem Telefon angemeldet sein, aber nur eines bekommt dort
dessen Benachrichtigungen: das zuletzt registrierte, unter Android das zuletzt angemeldete. Das andere Konto
sagt das unter **Benachrichtigungen** (auf dem iPhone **Mitteilungen**) und bekommt sie zurück, wenn sich das
erste abmeldet.

## Lesen und antworten

| In der App | Was Sie tun können |
|---|---|
| Posteingang | Meine, Nicht zugewiesen, Alle, Markiert, Zurückgestellt und Geschlossen, nach Posteingang gefiltert; Suche; Wischen zum Schließen, Zurückstellen oder Zuweisen. |
| Unterhaltung | Nachrichten, Notizen, Anhänge und wer sonst noch liest. Externe Bilder einer E-Mail bleiben gesperrt, bis Sie **Bilder laden** wählen. |
| Antworten | Antwort oder Notiz mit Erwähnungen, Textbausteinen, Signatur und Anhängen (bis 100 MiB je Nachricht); senden und schließen oder später senden. Ein Senden können Sie 6 Sekunden lang widerrufen. |
| Aktionen | Zuweisen, Status, Zurückstellen, Priorität, Labels, Spam. |
| Kontakt | Details, frühere Unterhaltungen und Notizen; Name und Attribute bearbeiten. |
| Aktivität | Was Sie betrifft, und Ihre Erwähnungen. |

Die Einstellungen des Arbeitsbereichs bleiben im Panel.

### Ohne Verbindung

| Was | Verhalten |
|---|---|
| Lesen | Listen und Unterhaltungen der letzten 30 Tage, die Sie geöffnet haben, liegen auf dem Telefon. Heruntergeladene Dateien werden beim nächsten Start der App gelöscht. |
| Antworten und Notizen | Sie warten auf dem Telefon und werden der Reihe nach gesendet, wenn die App offen ist und eine Verbindung hat. |
| Nach 20 Stunden | Was noch wartet, wird nicht von selbst gesendet: Prüfen Sie die Unterhaltung und senden Sie es dann erneut. |
| Vom Server abgelehnt | Es bleibt mit der Begründung stehen; Sie ändern oder löschen es. |
| Andere Aktionen | Zuweisen, Schließen und Ähnliches brauchen eine Verbindung. |

**Abmelden** löscht, was die App zu diesem Arbeitsbereich speichert, **auch nicht gesendete Antworten, Notizen
und Entwürfe**; vorher nennt sie ihre Zahl. Melden Sie sich ab, bevor Sie die App löschen.

## Einstellungen

Die Konto-Schaltfläche eines Arbeitsbereichs öffnet **Einstellungen**. Eine Änderung braucht eine Verbindung;
lehnt der Server sie ab, nennt die App den Grund und zeigt den alten Wert.

| Einstellung | Wirkung |
|---|---|
| Profil | Name, Foto und **Zeitzone**. Die E-Mail-Adresse wird angezeigt und lässt sich nicht ändern. |
| Dein Status | **Automatisch** oder **Abwesend**; für 1 Stunde, heute oder bis Sie es ändern. |
| Benachrichtigungen (iOS: **Mitteilungen**) | Siehe [Benachrichtigungen](#benachrichtigungen). |
| Signatur | Je Posteingang: dessen Standard, eine eigene oder keine. |
| Sprache | Für Panel, Benachrichtigungen und E-Mails, überall, wo Sie angemeldet sind. Die App selbst folgt der Sprache des Telefons. |
| Geräte und Apps | Die Telefone und Browser, die Benachrichtigungen bekommen (testen oder entfernen), und Ihre angemeldeten Apps. |
| Cache | Seine Größe und **Cache leeren**. Nicht gesendete Antworten, Notizen und Entwürfe bleiben. |
| Konto löschen | Öffnet die Kontoseite Ihres Servers im Browser; dort löschen Sie das Konto. |
| Abmelden | Meldet diese App vom Arbeitsbereich ab. |

Ihre Position ändern Sie im Panel unter **Einstellungen → Profil**. Ihre anderen
angemeldeten Apps können Sie auch hier abmelden, unter **Geräte und Apps**.

## Benachrichtigungen

Nach der ersten Anmeldung erklärt die App den Grund und fragt. Lehnen Sie ab, führt
**Einstellungen → Benachrichtigungen** zu den Einstellungen des Telefons. Unter Android brauchen
Benachrichtigungen die Google-Play-Dienste.

Browser und Telefon folgen denselben Einstellungen, die Sie in der App oder im Panel ändern:

| Einstellung | Auswahl |
|---|---|
| Benachrichtigungen pausieren (iOS: Mitteilungen pausieren) | 1 Stunde, 8 Stunden, 1 Tag oder 7 Tage; **Jetzt fortsetzen** beendet es. |
| Ruhezeiten | Von, bis und die Tage, in Ihrer Zeitzone. |
| Wann du benachrichtigt wirst | Je Ereignis: Push und E-Mail, eines davon oder nichts. **Nach Posteingang** ändert es für einen. |
| E-Mail-Verzögerung | Wie lange eine ungelesene Unterhaltung vor der E-Mail wartet. |
| Unterhaltungen automatisch folgen | Wenn Sie antworten oder eine Notiz schreiben oder darin erwähnt werden. |

Während Sie abwesend sind, erreicht Sie nur, was Ihres ist. Ein entferntes Telefon ist wieder da, sobald seine
App geöffnet wird; dauerhaft beenden Sie es, indem Sie [die App abmelden](#ein-verlorenes-telefon).

### Aus der Benachrichtigung antworten

Die Nachricht eines Kunden lässt sich nach dem Entsperren direkt in der Benachrichtigung beantworten. Die
Antwort geht sofort raus, ohne Zeit zum Widerrufen.

| Wenn | Dann |
|---|---|
| Sie nicht in 20 Sekunden (Android: 8) gesendet ist | Eine Benachrichtigung **Antwort noch nicht gesendet** behält den Text. Sie wartet in der App wie jede Antwort, und die Benachrichtigung verschwindet, sobald sie gesendet ist. |
| Der Server sie ablehnt | Eine Benachrichtigung meldet **Antwort nicht gesendet**; der Text liegt mit dem Grund in der App. |

## Was das Relay sieht

Apple und Google nehmen eine Benachrichtigung nur von dem an, der die Push-Zugangsdaten der App hat. Ein
Server kann also keine App benachrichtigen, die er nicht selbst gebaut hat. Ein Push-Relay hat diese
Zugangsdaten und reicht die Benachrichtigungen jedes Yuva-Servers weiter.

Der Server verschlüsselt jede Benachrichtigung mit einem Schlüssel, den nur er und dieses eine Gerät haben.
Relay, Apple und Google können sie nicht lesen: Das Telefon öffnet sie. Ein iPhone oder iPad, das eine nicht
öffnen kann, zeigt einen festen Text der App.

| Das Relay sieht | Es sieht nie |
|---|---|
| Geräte-Token, Plattform und ID der App | Wer wem was schreibt |
| Adresse und Relay-ID des sendenden Servers | Workspace, Posteingang oder Mitglied |
| Größe, Zeit, Dringlichkeit und die IDs, die Geräte und ersetzbare Benachrichtigungen unterscheiden | Den Schlüssel eines Geräts |

Es hat keine Datenbank und speichert nichts davon. Sein Log nennt die ID eines Servers, wenn er
einen Schlüssel bekommt, an eine Grenze stößt oder Apple oder Google einen Push ablehnt, nie eine Adresse, ein
Geräte-Token oder den Inhalt.

## Ein verlorenes Telefon

Melden Sie die App in der Yuva-App eines anderen Telefons ab, unter **Einstellungen → Geräte und Apps**, oder in
einem beliebigen Browser: **Einstellungen → Profil → Angemeldete Apps → Abmelden**
neben dem Telefon. Inhaber oder Admins können das auch unter **Einstellungen → Verbundene Apps** tun.
**Überall sonst abmelden …** und das Entfernen eines Passkeys melden ebenfalls alle Ihre Apps ab.

| Wann | Was passiert |
|---|---|
| Sofort, auf dem Server | Die Anmeldung des Telefons funktioniert nicht mehr; Push-Token und Schlüssel werden gelöscht, es wird also nichts Neues gesendet. Eine bereits unterwegs befindliche Benachrichtigung kann noch ankommen. |
| Wenn die App den Server das nächste Mal erreicht | Sie löscht die zwischengespeicherten Unterhaltungen, heruntergeladenen Dateien, den Push-Schlüssel und die Benachrichtigungen des Arbeitsbereichs und zeigt, dass Sie abgemeldet wurden. |
| Bis dahin erhalten | Nicht gesendete Antworten, Notizen und Entwürfe bleiben auf dem Telefon, bis Sie sich dort erneut anmelden oder den Arbeitsbereich vom Gerät entfernen. |
| Wenn das Telefon sich nie verbindet | Was darauf ist, bleibt. Es ist durch die Bildschirmsperre geschützt; nutzen Sie auch den Weg von Apple oder Google, um das Telefon zu sperren oder zu löschen. |

## Apps oder Benachrichtigungen ausschalten

Für Serverbetreiber. Variable setzen und neu starten.

| Einstellung | Wirkung |
|---|---|
| [`YUVA_MEMBER_APPS`](configuration.md#server)`=off` | Niemand kann sich mit den Yuva-Apps anmelden; angemeldete werden abgewiesen, zeigen **App nicht akzeptiert** und bekommen keine Benachrichtigungen. Anmeldung und Daten bleiben auf dem Telefon, und nach dem Einschalten funktionieren sie wieder. |
| [`YUVA_PUSH_RELAY`](configuration.md#server)`=off` | Die Apps funktionieren ohne Benachrichtigungen. |

Auch an einem Server ohne Panel (`YUVA_PANEL=false`) können sich die Apps nicht anmelden: Dort wird zugestimmt.

## Ein Relay betreiben

Ein eigenes Relay brauchen Sie nur für eine App, die Sie selbst bauen: Ein Relay sendet nur an Apps, deren
Zugangsdaten es hat. Es ist ein Befehl des Server-Images und braucht kein Postgres.

1. Erzeugen Sie sein Geheimnis und bewahren Sie es auf. Mit einem neuen Geheimnis sind alle ausgegebenen
   Schlüssel unbekannt, und die Server müssen neue holen.

   ```sh
   openssl rand -base64 32 > relay-secret
   ```

2. Für iOS erstellen Sie in Ihrem Apple-Entwicklerkonto einen APNs-Schlüssel (`.p8`) und notieren dessen
   Key-ID, Ihre Team-ID und die Bundle-ID der App. Für Android laden Sie aus dem Firebase-Projekt der App den
   JSON-Schlüssel eines Dienstkontos. Eines von beiden genügt.

3. Starten Sie es. Die Variablen stehen unter [Konfiguration](configuration.md#push-relay).

   ```sh
   docker run -d --name yuva-push-relay -p 127.0.0.1:8090:8080 \
     -e YUVA_RELAY_SECRET="$(cat relay-secret)" \
     -e YUVA_RELAY_APNS_KEY="$(cat AuthKey.p8)" \
     -e YUVA_RELAY_APNS_KEY_ID=ABC1234567 \
     -e YUVA_RELAY_APNS_TEAM_ID=DEF1234567 \
     -e YUVA_RELAY_APNS_BUNDLE_ID=com.example.inbox \
     -e YUVA_RELAY_FCM_SERVICE_ACCOUNT="$(cat service-account.json)" \
     -e YUVA_CLIENT_IP_HEADER=X-Forwarded-For \
     -e YUVA_TRUSTED_PROXIES=172.16.0.0/12 \
     ghcr.io/productdevbook/yuva:<version> push-relay
   ```

4. Stellen Sie es hinter einen Proxy mit `https`. Nennen Sie in `YUVA_CLIENT_IP_HEADER` den Header mit der
   Adresse des Clients: Ohne ihn zählen alle Server als eine Adresse und bekommen zusammen nur 10 Schlüssel
   am Tag. Eine Adresse darf einen Port haben; alles, was keine Adresse ist, zählt als eine gemeinsame Adresse.

5. Prüfen Sie es: `GET /healthz` antwortet mit `200`.

Betreiben Sie einen Prozess: Die Grenzen zählt er in seinem Speicher. Nach einem Neustart beginnen sie neu.

### Einen Server darauf einstellen

Setzen Sie auf jedem Yuva-Server, dessen Mitglieder Ihre App nutzen, die Adresse des Relays und starten Sie ihn neu:

```sh
YUVA_PUSH_RELAY=https://push.example.com
```

Seinen Schlüssel holt der Server beim ersten Push vom Relay. Ein Relay auf einer privaten Adresse braucht auch
`YUVA_WEBHOOK_ALLOW_PRIVATE=true`. Ein Server nutzt ein einziges Relay für alle Mitglieds-Apps: Solange es Ihres
ist, bekommen Yuvas eigene Apps aus den Stores von diesem Server keinen Push.

### Aufrufe

| Aufruf | Wirkung |
|---|---|
| `POST /v1/servers` | Leerer Body. `201 {"server_id", "key"}`: der Schlüssel, mit dem ein Server sendet. |
| `POST /v1/push` | `Authorization: Bearer <key>` und `{"platform": "ios"\|"android", "environment": "production"\|"sandbox", "app_id", "token", "device_id", "payload", "collapse_id"?, "urgency": "normal"\|"high", "ttl"}`. `payload` ist Base64, `device_id` eine UUID, `ttl` in Sekunden. Ein Push ersetzt einen früheren mit derselben `collapse_id` vom selben Server, nie den eines anderen. `200 {}`, wenn Apple oder Google angenommen hat. |

| Fehler | Wann |
|---|---|
| `400 validation_failed` | Ein Feld fehlt oder ist falsch; der Text nennt es. |
| `401 invalid_key` | Der Schlüssel stammt nicht von diesem Relay. |
| `403 server_blocked` | Die ID des Servers steht in `YUVA_RELAY_BLOCKED`. |
| `410 token_gone` | Das Geräte-Token gilt nicht mehr; vergessen Sie das Gerät. |
| `413 payload_too_large` | `payload` ist länger als 3500 Zeichen. |
| `422 app_not_served` | Das Relay hat keine Zugangsdaten für diese App. |
| `429 rate_limited` | Mehr als 10 neue Schlüssel am Tag von einer Adresse (IPv6 /64), 600 Pushes pro Minute oder 100.000 am Tag von einem Server, 60 pro Minute von einem Server an ein Gerät oder 240 pro Minute von allen Servern an ein Gerät. `Retry-After` nennt die Wartezeit in Sekunden. |
| `502 upstream_unavailable` | Apple oder Google hat nicht angenommen. Der Grund steht im Log des Relays. |

### Einen Server sperren

Für einen Server, der zu viel sendet, steht im Log eine Zeile `push limit reached` mit seiner `server_id` und dem
`limit`, höchstens einmal pro Minute und Server. Beim `limit` `device from all servers` können andere Server die
Ursache sein. Ein Server, der unter den Grenzen bleibt, erscheint nur, wenn er seinen Schlüssel bekommt
(`relay key given out`) und wenn Apple oder Google einen Push ablehnt.

Tragen Sie die `server_id` in `YUVA_RELAY_BLOCKED` ein und starten Sie das Relay neu.

## Die App selbst bauen

Die Quellen liegen unter AGPL-3.0 in [`apps/ios`](../../apps/ios) und [`apps/android`](../../apps/android).
Ihr eigener Build meldet sich ohne weitere Einstellungen an jedem Server an. Benachrichtigungen brauchen
[ein eigenes Relay](#ein-relay-betreiben): Das voreingestellte sendet nur an die Store-Apps.

**iOS.** Öffnen Sie `apps/ios/Yuva.xcodeproj` in Xcode mit dem iOS-27-SDK. Wählen Sie unter Signing &
Capabilities Ihr Team für die App und ihre Benachrichtigungserweiterung und geben Sie beiden eigene Bundle-IDs
(die der Erweiterung beginnt mit der der App). Starten Sie sie. Für Benachrichtigungen geben Sie dem Relay
einen APNs-Schlüssel desselben Teams und die Bundle-ID der App.

**Android.** Mit JDK 21 und dem Android SDK:

```sh
cd apps/android
./gradlew :app:installDebug \
  -Pyuva.firebase.project=my-project \
  -Pyuva.firebase.app_id=1:123456789012:android:0123456789abcdef \
  -Pyuva.firebase.api_key=AIza... \
  -Pyuva.firebase.sender_id=123456789012
```

Die vier Werte gehören zu einer Android-App, die in Ihrem Firebase-Projekt als `com.useyuva.app` registriert
ist; geben Sie dem Relay ein Dienstkonto dieses Projekts. Ohne sie wird die App gebaut und hat keine
Benachrichtigungen.

Was die Apps speichern und senden, steht unter [Datenschutz der Yuva-Apps](member-apps-privacy.md).
