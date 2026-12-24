# Installation

Yuva läuft auf einem Host mit Docker Compose oder auf Kubernetes mit dem [Helm-Chart](#kubernetes-mit-helm), hinter einem Reverse Proxy, der HTTPS ausliefert. Sie
brauchen Docker (oder einen Cluster), einen Hostnamen mit TLS und ein SMTP-Konto für Anmeldecodes.

> [!WARNING]
> Yuva ist in der Beta. Lesen Sie den Hinweis in der [README](../../README.md), bevor Sie echte
> Unterhaltungen darin führen.

## Schnellstart mit Compose

### 1. `compose.yaml` schreiben

Legen Sie auf dem Host ein Verzeichnis an, zum Beispiel `/opt/yuva`, und speichern Sie darin diese
Datei:

```yaml
name: yuva

services:
  db:
    image: postgres:18
    environment:
      POSTGRES_USER: yuva
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?set POSTGRES_PASSWORD in .env}
      POSTGRES_DB: yuva
    volumes:
      - db:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U yuva -d yuva"]
      interval: 5s
      timeout: 3s
      retries: 30
    restart: unless-stopped

  yuva:
    image: ghcr.io/productdevbook/yuva:0.9.0
    env_file: .env
    environment:
      YUVA_DATABASE_URL: postgres://yuva:${POSTGRES_PASSWORD}@db:5432/yuva?sslmode=disable
      YUVA_STORAGE: local
      YUVA_STORAGE_DIR: /data/attachments
    ports:
      - "127.0.0.1:8080:8080"
    volumes:
      - attachments:/data
    depends_on:
      db:
        condition: service_healthy
    restart: unless-stopped

volumes:
  db:
  attachments:
```

### 2. `.env` schreiben

Legen Sie die Datei neben `compose.yaml` und führen Sie `chmod 600 .env` aus. Ersetzen Sie jedes
`<openssl rand …>` durch die Ausgabe dieses Befehls:

```sh
POSTGRES_PASSWORD=<openssl rand -hex 24>
YUVA_PUBLIC_URL=https://support.example.com
YUVA_MASTER_KEY=<openssl rand -base64 32>
YUVA_INGRESS_SECRET=<openssl rand -hex 32>
YUVA_CLIENT_IP_HEADER=X-Real-IP
YUVA_TRUSTED_PROXIES=172.16.0.0/12

YUVA_SMTP_HOST=smtp.example.com
YUVA_SMTP_USERNAME=yuva@example.com
YUVA_SMTP_PASSWORD=<password>
YUVA_SMTP_FROM=Yuva <yuva@example.com>
```

Bewahren Sie eine Kopie von `YUVA_MASTER_KEY` außerhalb des Servers auf ([Master-Key](#master-key)).

### 3. Starten

```sh
docker run --rm ghcr.io/productdevbook/yuva:0.9.0 vapid-keys >> .env
docker compose up -d
curl -s http://127.0.0.1:8080/readyz     # {"status":"ok"}
```

Die erste Zeile fügt die Web-Push-Schlüssel hinzu. Der Server führt vor dem Start die
Datenbankmigrationen aus.

### 4. Den ersten Inhaber anlegen

Ohne `YUVA_SIGNUP=open` ist die Registrierung nur auf Einladung möglich ([Konfiguration](configuration.md)); den ersten Inhaber anlegen:

```sh
docker compose exec yuva /yuva bootstrap --email you@example.com --workspace "Example" --name "Your Name"
```

### 5. Hinter HTTPS stellen

Richten Sie Ihren Reverse Proxy auf `127.0.0.1:8080`. Mit Caddy:

```
support.example.com {
	reverse_proxy 127.0.0.1:8080 {
		header_up X-Real-IP {remote_host}
	}
}
```

Öffnen Sie `YUVA_PUBLIC_URL`, geben Sie Ihre Adresse ein und melden Sie sich mit dem Code aus der
E-Mail an. Ohne SMTP steht der Code in `docker compose logs yuva`.

### 6. Einrichten, was Sie brauchen

Die erste Inhaberin oder der erste Inhaber landet auf **New**, den Konversationen, die noch niemand
übernommen hat. Solange die Einrichtung nicht fertig ist, zeigt die Seitenleiste **Setup** mit Ihrem
Fortschritt, zum Beispiel 1/4; darüber erreichen Sie **Set up Yuva** (`/setup`). Es hat sechs Karten; wählen
Sie die, die Sie wollen. Jede dauert ein paar Minuten, und Sie können jederzeit zurückkommen:

| Karte | Was sie tut | Anleitung |
|---|---|---|
| Website chat | Chat auf Ihrer Website | [Web-Widget](widget.md) |
| E-mail | Eine Support-Adresse, die zu Unterhaltungen wird | [E-Mail](email.md) |
| Mobile app | Chat in Ihrer App | [Mobile-SDKs](mobile.md) |
| Documentation site | Bewertungen, Feedback und Diskussionen in Ihrer Dokumentation | [Dokumentationsseiten](documentation-pages.md) |
| Analytics | Besucher einer Website oder App, ohne Cookies | [Analytics](analytics.md) |
| Newsletter | Eine Mailingliste mit Anmeldeformularen | [Listen](lists.md) |

Eine eingerichtete Karte zeigt, wie viele Sie haben, und öffnet den Ort, an dem Sie sie ändern. Yuva
öffnet die Einrichtung nicht von selbst; **Do this later** bringt Sie dorthin zurück, wo Sie waren.
Laden Sie danach Ihr Team ein.

Alle öffnen auf **New**. Der Posteingang liegt für Inhaber und Admins unter `/conversations`, für Agents
unter `/`. Das Kreuz am Eintrag der Seitenleiste blendet ihn für Sie aus.
Die Abkürzung zur Analytics-Einrichtung, `/analytics/new`, funktioniert weiterhin.

## Kubernetes mit Helm

Yuva hat ein Helm-Chart, das mit jedem Release unter `oci://ghcr.io/productdevbook/charts/yuva` und der Version des Servers veröffentlicht wird. Es bringt keine Datenbank mit: Nutzen Sie ein verwaltetes Postgres 16 oder neuer oder eines, das ein Operator wie [CloudNativePG](https://cloudnative-pg.io) betreibt.

### 1. Secret anlegen

Legen Sie Datenbank-URL und Master-Key ([Master-Key](#master-key)) zusammen mit Ingress-Secret und SMTP-Zugang in ein Secret. S3-Schlüssel und die Web-Push-Schlüssel aus `yuva vapid-keys` kommen unter `YUVA_S3_ACCESS_KEY_ID`, `YUVA_S3_SECRET_ACCESS_KEY`, `YUVA_VAPID_PUBLIC_KEY` und `YUVA_VAPID_PRIVATE_KEY` in dasselbe Secret:

```sh
kubectl create namespace yuva
kubectl -n yuva create secret generic yuva \
  --from-literal=YUVA_DATABASE_URL='postgres://yuva:<password>@<host>:5432/yuva?sslmode=require' \
  --from-literal=YUVA_MASTER_KEY="$(openssl rand -base64 32)" \
  --from-literal=YUVA_INGRESS_SECRET="$(openssl rand -hex 32)" \
  --from-literal=YUVA_SMTP_USERNAME='yuva@example.com' \
  --from-literal=YUVA_SMTP_PASSWORD='<password>'
```

### 2. `values.yaml` schreiben

Setzen Sie `publicUrl`, verweisen Sie mit `secrets.existingSecret` auf das Secret und legen Sie weitere [Einstellungen](configuration.md) unter `env` ab. Ingress-Klasse und Annotationen unten gelten für ingress-nginx; Ihr Ingress muss Anfragen von mindestens 26 MiB annehmen und WebSockets durchreichen ([Reverse Proxy und TLS](#reverse-proxy-und-tls)):

```yaml
publicUrl: https://support.example.com
secrets:
  existingSecret: yuva
env:
  YUVA_CLIENT_IP_HEADER: X-Real-IP
  YUVA_TRUSTED_PROXIES: 10.0.0.0/8
  YUVA_SMTP_HOST: smtp.example.com
  YUVA_SMTP_FROM: Yuva <yuva@example.com>
ingress:
  enabled: true
  className: nginx
  annotations:
    nginx.ingress.kubernetes.io/proxy-body-size: 30m
    nginx.ingress.kubernetes.io/proxy-read-timeout: "120"
    nginx.ingress.kubernetes.io/proxy-send-timeout: "120"
  tls:
    - secretName: yuva-tls
      hosts: [support.example.com]
```

### 3. Installieren

```sh
helm install yuva oci://ghcr.io/productdevbook/charts/yuva --version 0.9.0 -n yuva -f values.yaml
```

### 4. Den ersten Inhaber anlegen

```sh
kubectl -n yuva exec deploy/yuva -c yuva -- \
  /yuva bootstrap --email you@example.com --workspace "Example" --name "Your Name"
```

Migrationen laufen vor jedem Pod-Start in einem Init-Container. Anhänge liegen standardmäßig auf einem Volume, das nur ein Replikat erlaubt; für mehrere Replikate nutzen Sie S3 (`storage.driver: s3` und die `YUVA_S3_*`-[Einstellungen](configuration.md)). Setzt Ihr Load Balancer Sticky-Session-Cookies, stellen Sie `service.analytics.separateService: true` ein, damit das Analytics-Skript und sein Endpunkt nie eines bekommen. Alle Werte stehen in der [README](https://github.com/productdevbook/yuva/blob/main/deploy/helm/yuva/README.md) des Charts.

## Postgres bei Neon

[Neon](https://neon.com) betreibt Postgres für Sie, ob mit Compose oder Kubernetes.

1. Legen Sie ein Neon-Projekt mit Postgres 16 oder neuer an, in der Region, die Ihrem Yuva-Server am
   nächsten ist. Jede Abfrage legt diese Strecke zurück.
2. Öffnen Sie im Projekt **Connect**, schalten Sie **Connection pooling** aus und kopieren Sie die
   Verbindungs-URL. Der Hostname darf kein `-pooler` enthalten: Yuva nutzt `LISTEN` für
   Live-Aktualisierungen und Sitzungssperren, die die gepoolte Verbindung nicht unterstützt. Yuva würde
   damit starten, aber Live-Aktualisierungen würden nicht funktionieren.
3. Mit Compose löschen Sie aus `compose.yaml` den Dienst `db`, das Volume `db`, `depends_on` und die
   Zeile `YUVA_DATABASE_URL` unter `environment`. Ersetzen Sie in `.env` `POSTGRES_PASSWORD` durch:

   ```sh
   YUVA_DATABASE_URL=postgresql://<user>:<password>@ep-example-123456.eu-central-1.aws.neon.tech/neondb?sslmode=require
   ```

   Auf Kubernetes verwenden Sie die URL als `YUVA_DATABASE_URL` im [Secret](#1-secret-anlegen).
4. Starten Sie Yuva wie oben. Der erste Start legt die Tabellen und die Erweiterung `pg_trgm` an; ist die
   Datenbank weit entfernt, kann das einige Minuten dauern.

Yuva hält eine Verbindung offen und prüft ständig auf Aufgaben, daher skaliert die Datenbank nicht auf null.
Wählen Sie einen Tarif, dessen Compute-Stunden für den ganzen Monat reichen; der Free-Tarif genügt, um Yuva
auszuprobieren.

## Referenz

### Voraussetzungen

| Was | Hinweise |
|---|---|
| Postgres 16 oder neuer | Enthält alles. Kein Redis. Die Datenbank muss die Erweiterung `pg_trgm` erlauben, die die E-Mail-Suche nutzt: Sie ist seit PostgreSQL 13 vertrauenswürdig, der Datenbankbenutzer von Yuva braucht also nur `CREATE` auf der Datenbank, und verwaltete Postgres-Dienste liefern sie mit. |
| SMTP-Konto | Für Anmeldecodes und Benachrichtigungen. Ohne Konto landen nur Anmeldecodes im Log, andere E-Mails werden nicht gesendet. |
| Speicher für Anhänge | Ein Docker-Volume oder S3 mit `YUVA_STORAGE=s3` und den `YUVA_S3_*`-[Einstellungen](configuration.md#dateien-und-speicher). |
| Hostname mit TLS | Passkeys und Web Push brauchen HTTPS. |

### Reverse Proxy und TLS

Yuva spricht unverschlüsseltes HTTP auf Port 8080 und liefert alles vom Wurzelpfad eines Hostnamens
aus. Machen Sie den Metrik-Port 9090 nicht öffentlich. Der Proxy muss:

- WebSocket-Upgrades auf `/v1/realtime` und `/client/v1/realtime` durchreichen;
- inaktive Verbindungen länger als 60 Sekunden offen halten;
- Request-Bodys von mindestens 26 MiB annehmen;
- den in `YUVA_CLIENT_IP_HEADER` genannten Header mit der Client-Adresse überschreiben;
- die Header `Host` und `Origin` unverändert lassen.

Tragen Sie die Adressen Ihres Proxys außerdem in `YUVA_TRUSTED_PROXIES` ein. Ohne sie wird der
Header von jedem gelesen, der ihn sendet: wer den Server direkt erreicht, wählt seine
Rate-Limit-Identität selbst.

Caddy erledigt das alles mit der Konfiguration oben. Hinter dem Proxy von Cloudflare setzen Sie
`YUVA_CLIENT_IP_HEADER=CF-Connecting-IP`. nginx:

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name support.example.com;
    ssl_certificate     /etc/ssl/support.example.com/fullchain.pem;
    ssl_certificate_key /etc/ssl/support.example.com/privkey.pem;

    client_max_body_size 30m;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection $connection_upgrade;
        proxy_read_timeout 120s;
        proxy_buffering off;
    }
}

map $http_upgrade $connection_upgrade {
    default upgrade;
    ''      close;
}
```

### Öffentliche URL

`YUVA_PUBLIC_URL` ist die Adresse des Panels, des Widgets, der API und der Links in E-Mails. Legen
Sie sie fest, bevor Ihr Team Passkeys anlegt, denn diese sind an ihren Hostnamen gebunden
([Konfiguration](configuration.md#anmeldung-und-passkeys)).

### Master-Key

`YUVA_MASTER_KEY` verschlüsselt die Geheimnisse, die Yuva speichert: SMTP-Passwörter von
E-Mail-Kanälen, Identitäts-Secrets von Posteingängen und Signatur-Secrets von Webhooks. Erzeugen Sie
ihn einmal mit `openssl rand -base64 32` und sichern Sie ihn getrennt von der Datenbank, zum
Beispiel in einem Passwortmanager.

Ohne den Schlüssel verliert eine wiederhergestellte Datenbank diese Geheimnisse: E-Mail funktioniert
nicht mehr, Apps können keine Nutzer anmelden und Webhooks bleiben unsigniert, bis jedes Geheimnis
neu eingetragen ist. Ein geänderter Schlüssel hat dieselbe Wirkung, wenn Sie ihn nicht wie unter
[Master-Key rotieren](operations.md#master-key-rotieren) beschrieben rotieren.

### VAPID-Schlüssel

Push-Benachrichtigungen für Mitglieder brauchen das Schlüsselpaar aus `yuva vapid-keys` in `.env`.
Ohne das Paar bekommen Mitglieder nur Benachrichtigungen per E-Mail. Behalten Sie das Paar: Ändert
es sich, müssen Mitglieder die Benachrichtigungen neu einschalten.

### Docker-Image

`ghcr.io/productdevbook/yuva:<version>` läuft auf `linux/amd64` und `linux/arm64` als
Nicht-Root-Benutzer, mit den Ports `8080` (HTTP) und `9090` (Metriken). Sein Entrypoint ist das
Binary `yuva`, das auch die [Operator-Befehle](operations.md#operator-befehle) ausführt. Zum Selbstbauen checken
Sie den Release-Tag aus und führen aus:

```sh
docker build -f deploy/Dockerfile --build-arg VERSION=0.9.0 -t ghcr.io/productdevbook/yuva:0.9.0 .
```

`deploy/compose.yaml` im Repository ist nur für die Entwicklung gedacht. Betreiben Sie es nicht in
Produktion. Es veröffentlicht alle Ports nur auf `127.0.0.1`, und der Server lehnt dessen feste,
öffentliche Geheimnisse (Master-Key, Ingress-Secret, privater VAPID-Schlüssel) ab, wenn
`YUVA_PUBLIC_URL` nicht `localhost` oder eine Loopback-Adresse ist.
