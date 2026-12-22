# Mitglieds-Apps

Mitglieder antworten in nativen iOS- und Android-Apps. Wie sich eine App anmeldet und was sie darf, steht
unter [Headless](headless.md#mitglieds-apps). Hier geht es um ihre Push-Benachrichtigungen.

## Was das Relay sieht

Apple und Google nehmen eine Benachrichtigung nur von dem an, der die Push-Zugangsdaten der App hat. Ein
Server kann also keine App benachrichtigen, die er nicht selbst gebaut hat. Ein Push-Relay hat diese
Zugangsdaten und reicht die Benachrichtigungen jedes Yuva-Servers weiter.

Der Server verschlüsselt jede Benachrichtigung mit einem Schlüssel, den nur er und dieses eine Gerät haben.
Relay, Apple und Google können sie nicht lesen: Das Telefon öffnet sie. Bis dahin, oder wenn das nicht geht,
zeigt ein iPhone einen festen Text der App.

| Das Relay sieht | Es sieht nie |
|---|---|
| Geräte-Token, Plattform und ID der App | Wer wem was schreibt |
| Adresse und Relay-ID des sendenden Servers | Workspace, Posteingang oder Mitglied |
| Größe, Zeit, Dringlichkeit und die IDs, die Geräte und ersetzbare Benachrichtigungen unterscheiden | Den Schlüssel eines Geräts |

Es hat keine Datenbank und speichert nichts davon. Sein Log nennt bei einem fehlgeschlagenen Push die
Server-ID und den Grund, nie ein Geräte-Token oder den Inhalt.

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

Tragen Sie seine `server_id`, die im Log steht, in `YUVA_RELAY_BLOCKED` ein und starten Sie das Relay neu.
