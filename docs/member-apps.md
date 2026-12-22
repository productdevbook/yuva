# Member apps

Members answer from native iOS and Android apps. How an app signs in and what it may do is in
[Headless](headless.md#member-apps). This page is about their push notifications.

## What the relay sees

Apple and Google accept a notification only from the holder of an app's push credentials, so a server
cannot notify an app it did not build. A push relay holds those credentials and passes the
notifications of any Yuva server on.

A server encrypts each notification with a key that only it and that one device have. The relay, Apple
and Google cannot read it: the phone opens it. Until then, or when it cannot, an iPhone shows a fixed
text of the app.

| The relay sees | It never sees |
|---|---|
| The device token, the platform and the app's id | Who wrote, to whom, and what |
| The sending server's address and relay id | The workspace, the inbox or the member |
| The size, the time, the urgency, and the ids that tell devices and replaceable notifications apart | The key of a device |

It has no database and stores none of this. Its log names the server id and the reason of a failed push,
never a device token or a payload.

## Run a relay

You need your own relay only for an app you build yourself: a relay sends only to the apps whose
credentials it has. It is a command of the server image and needs no Postgres.

1. Make its secret, and keep it. A new secret makes every key it gave out unknown, and servers must ask
   for new ones.

   ```sh
   openssl rand -base64 32 > relay-secret
   ```

2. For iOS, make an APNs key (`.p8`) in your Apple developer account and note its key ID, your team ID
   and the app's bundle ID. For Android, download a service account's JSON key from the app's Firebase
   project. One of the two is enough.

3. Start it. The variables are in [Configuration](configuration.md#push-relay).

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

4. Put it behind a proxy with `https`. Name the header with the client's address in
   `YUVA_CLIENT_IP_HEADER`: without it all servers count as one address, and together get only 10 keys a
   day. An address may carry a port; whatever is not an address counts as one shared address.

5. Check it: `GET /healthz` answers `200`.

Run one process: the limits are counted in its memory. A restart begins them anew.

### Point a server at it

On each Yuva server whose members use your app, set the relay's address and restart:

```sh
YUVA_PUSH_RELAY=https://push.example.com
```

The server asks the relay for its key with the first push. A relay on a private address also needs
`YUVA_WEBHOOK_ALLOW_PRIVATE=true`. A server uses one relay for all its member apps, so Yuva's own apps from
the stores get no push from that server while it uses yours.

### Calls

| Call | Does |
|---|---|
| `POST /v1/servers` | Empty body. `201 {"server_id", "key"}`: the key a server sends with. |
| `POST /v1/push` | `Authorization: Bearer <key>` and `{"platform": "ios"\|"android", "environment": "production"\|"sandbox", "app_id", "token", "device_id", "payload", "collapse_id"?, "urgency": "normal"\|"high", "ttl"}`. `payload` is base64, `device_id` a UUID, `ttl` in seconds. A push replaces an earlier one with the same `collapse_id` from the same server, never another server's. `200 {}` when Apple or Google took it. |

| Error | When |
|---|---|
| `400 validation_failed` | A field is missing or wrong; the detail names it. |
| `401 invalid_key` | The key is not one of this relay's. |
| `403 server_blocked` | The server's id is in `YUVA_RELAY_BLOCKED`. |
| `410 token_gone` | The device token is no longer valid; forget the device. |
| `413 payload_too_large` | `payload` is longer than 3500 characters. |
| `422 app_not_served` | The relay has no credentials for this app. |
| `429 rate_limited` | Over 10 new keys a day from one address (IPv6 /64), 600 pushes a minute or 100,000 a day from one server, 60 a minute from one server to one device, or 240 a minute to one device from all servers. `Retry-After` says how many seconds to wait. |
| `502 upstream_unavailable` | Apple or Google did not take it. The reason is in the relay's log. |

### Block a server

Add its `server_id`, which the log shows, to `YUVA_RELAY_BLOCKED` and restart the relay.
