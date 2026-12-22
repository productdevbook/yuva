# Member apps

Yuva has iOS and Android apps in which members read and answer conversations, on useyuva.com or any Yuva
server of their own, with nothing to set up on the server. This page is for the people who use them and for
whoever runs the server.

The apps are not in the App Store or Google Play yet; until then, [build them yourself](#build-the-app-yourself).

## Connect

You need iOS or iPadOS 27 or Android 16 or newer, and a server address that starts with `https://`. The apps
speak English, Turkish and German.

1. Open the app and choose **useyuva.com** or **Your own server**. For your own, type the address you open
   Yuva at in a browser, such as `support.example.com`, and continue.
2. The server's sign-in page opens in a browser. Sign in as you do in the panel: e-mail code, passkey or
   single sign-on.
3. Choose the workspace and press **Sign in**. Continue only if you just started this sign-in on this phone:
   the page names the device, because another app can pose as Yuva's.

You get an e-mail about each new sign-in. The app acts as you, with your role and inboxes. It stays signed in
as long as you use it: after 90 days without use, or 30 days after a single sign-on, sign in again.

If the app says the server does not accept it, the administrator has to update Yuva or
[turn member apps on](#turn-apps-or-notifications-off).

## Several workspaces

Each sign-in is one workspace. In **Workspaces**, **Add workspace** adds another one on the same server and
**Add server** one on another server. The list shows the unread count of each, and a notification opens in its
own workspace. **Sign out** is behind the account button of a workspace and leaves the others signed in.

## Read and answer

| In the app | What you can do |
|---|---|
| Inbox | Mine, Unassigned, All, Starred, Snoozed and Closed, filtered by inbox; search; swipe to close, snooze or assign. |
| Conversation | Messages, notes and attachments, and who else is looking. Remote images of an e-mail stay blocked until **Load images**. |
| Answer | A reply or a note, with mentions, canned replies, your signature and attachments (up to 100 MiB in one message); send and close, or send later. You can undo a send for 6 seconds. |
| Actions | Assign, status, snooze, priority, labels, spam. |
| Contact | Details, earlier conversations and notes; edit the name and attributes. |
| Activity | What concerns you, and your mentions. |

Everything else, such as your profile, notification settings and workspace settings, stays in the panel.

### Without a connection

| What | How it behaves |
|---|---|
| Reading | Lists and conversations opened in the last 30 days are on the phone. Files you downloaded are deleted when the app next starts. |
| Replies and notes | They wait on the phone and are sent in order when the app is open and has a connection. |
| After 20 hours | One that still waits is not sent by itself: check the conversation, then send it again. |
| Refused by the server | It stays, with the reason, for you to change or delete. |
| Other actions | Assigning, closing and the like need a connection. |

**Sign out** deletes what the app keeps of that workspace, **including replies, notes and drafts that were
not sent**; it says how many before it does. Sign out before you delete the app.

## Notifications

After the first sign-in the app explains why and asks. If you say no, open the account button later:
**Turn on notifications**, or your phone's settings, changes it. On Android, notifications need Google Play
services.

You get what the browser gets, under the same settings: events, inboxes, away, pause and quiet hours, set in
the panel under **Settings → Notifications**. There you also see your phones, with **Test** and **Remove…**. A
removed phone comes back when its app is opened; to stop it for good, [sign the app out](#a-lost-phone).

You can answer a customer's message from the notification. A reply that cannot be sent is kept in the app,
and a notification says so.

## What the relay sees

Apple and Google accept a notification only from the holder of an app's push credentials, so a server
cannot notify an app it did not build. A push relay holds those credentials and passes the
notifications of any Yuva server on.

A server encrypts each notification with a key that only it and that one device have. The relay, Apple
and Google cannot read it: the phone opens it. An iPhone or iPad that cannot open one shows a fixed
text of the app.

| The relay sees | It never sees |
|---|---|
| The device token, the platform and the app's id | Who wrote, to whom, and what |
| The sending server's address and relay id | The workspace, the inbox or the member |
| The size, the time, the urgency, and the ids that tell devices and replaceable notifications apart | The key of a device |

It has no database and stores none of this. Its log names the server id and the reason of a failed push,
never a device token or a payload.

## A lost phone

Sign the app out from any browser: **Settings → Profile → Signed-in apps → Sign out** next to the phone. An
owner or admin can also end it under **Settings → Connected apps**. **Sign out everywhere else** and removing a
passkey sign all your apps out too.

| When | What happens |
|---|---|
| At once, on the server | The phone's sign-in stops working, and its push token and key are deleted, so no new notification is sent. One already on its way may still arrive. |
| When the app next reaches the server | It deletes the cached conversations, downloaded files, the push key and the workspace's notifications, and shows that you were signed out. |
| Kept until then | Unsent replies, notes and drafts stay on the phone until you sign in there again or remove the workspace from it. |
| If the phone never connects | What is on it stays. It is protected by the phone's screen lock, so also use Apple's or Google's way to lock or erase the phone. |

## Turn apps or notifications off

For whoever runs the server. Set the variable and restart.

| Setting | Effect |
|---|---|
| [`YUVA_MEMBER_APPS`](configuration.md#server)`=off` | Nobody can sign in with the Yuva apps, signed-in ones are refused and show **App not accepted**, and no notification is sent to them. They keep their sign-in and what is on the phone, and work again when you turn it on. |
| [`YUVA_PUSH_RELAY`](configuration.md#server)`=off` | The apps work, without notifications. |

The apps also cannot sign in to a server that runs without the panel (`YUVA_PANEL=false`): consent is given
there.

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

## Build the app yourself

The sources are in [`apps/ios`](../apps/ios) and [`apps/android`](../apps/android), under AGPL-3.0. A build
of yours signs in to any server without further settings. Notifications need [your own relay](#run-a-relay):
the default relay sends only to the store apps.

**iOS.** Open `apps/ios/Yuva.xcodeproj` in Xcode with the iOS 27 SDK. Under Signing & Capabilities choose your
team for the app and its notification extension, and give them your own bundle IDs (the extension's starts
with the app's). Run it. For notifications, give the relay an APNs key of the same team and the app's bundle
ID.

**Android.** With JDK 21 and the Android SDK:

```sh
cd apps/android
./gradlew :app:installDebug \
  -Pyuva.firebase.project=my-project \
  -Pyuva.firebase.app_id=1:123456789012:android:0123456789abcdef \
  -Pyuva.firebase.api_key=AIza... \
  -Pyuva.firebase.sender_id=123456789012
```

The four values are those of an Android app registered as `com.useyuva.app` in your Firebase project; give the
relay a service account of that project. Without them the app builds and has no notifications.

What the apps store and send is in [Privacy of the Yuva apps](member-apps-privacy.md).
