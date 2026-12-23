# Member apps

Yuva has iOS and Android apps in which members read and answer conversations, on useyuva.com or any Yuva
server of their own, with nothing to set up on the server. This page is for the people who use them and for
whoever runs the server.

The apps are not in the App Store or Google Play; for now, [build them yourself](#build-the-app-yourself).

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
own workspace. **Sign out** is in the settings of a workspace and leaves the others signed in.

Two members of one workspace can be signed in on one phone, but only one of them gets its notifications there:
the last one to register, on Android the last one who signed in. The other account says so under
**Notifications** and gets them back when the first one signs out.

## Read and answer

| In the app | What you can do |
|---|---|
| Inbox | Mine, Unassigned, All, Starred, Snoozed and Closed, filtered by inbox; search; swipe to close, snooze or assign. |
| Conversation | Messages, notes and attachments, and who else is looking. Remote images of an e-mail stay blocked until **Load images**. |
| Answer | A reply or a note, with mentions, canned replies, your signature and attachments (up to 100 MiB in one message); send and close, or send later. You can undo a send for 6 seconds. |
| Actions | Assign, status, snooze, priority, labels, spam. |
| Contact | Details, earlier conversations and notes; edit the name and attributes. |
| Activity | What concerns you, and your mentions. |

Workspace settings stay in the panel.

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

## Settings

The account button of a workspace opens **Settings**. A change needs a connection; if the server refuses it,
the app says why and shows the old value.

| Setting | What it does |
|---|---|
| Profile | Your name, photo and **Time zone**. Your e-mail address is shown and cannot be changed. |
| Your status | **Automatic** or **Away**; away for 1 hour, today or until you change it. |
| Notifications | See [Notifications](#notifications). |
| Signature | Per inbox: the inbox's default, your own or none. |
| Language | Of the panel, notifications and e-mails, everywhere you are signed in. The app itself follows the phone's language. |
| Devices and apps | The phones and browsers that get notifications (test or remove one) and your signed-in apps. |
| Cache | Its size and **Clear cache**. Replies, notes and drafts not yet sent stay. |
| Delete account | Opens your server's account page in the browser, where you delete the account. |
| Sign out | Signs this app out of the workspace. |

Your job title is changed in the panel, under **Settings → Profile**. Your other signed-in apps can be signed
out here too, under **Devices and apps**.

## Notifications

After the first sign-in the app explains why and asks. If you say no, **Settings → Notifications** has the way
to your phone's settings. On Android, notifications need Google Play services.

The browser and the phone follow the same settings, which you can change in the app or in the panel:

| Setting | Choices |
|---|---|
| Pause notifications | 1 hour, 8 hours, 1 day or 7 days; **Resume now** ends it. |
| Quiet hours | From, to and the days, in your time zone. |
| When to notify you | For each event: push and e-mail, one of them, or nothing. **By inbox** changes it for one inbox. |
| Email delay | How long an unread conversation waits before the e-mail. |
| Follow conversations automatically | When you reply or write a note, or are mentioned in one. |

While you are away, only what is yours reaches you. A removed phone comes back when its app is opened; to stop
it for good, [sign the app out](#a-lost-phone).

### Reply from the notification

A customer's message can be answered in its notification, after unlocking the phone. It is sent at once, with
no time to undo.

| If | Then |
|---|---|
| It is not sent within 20 seconds (8 on Android) | A notification **Reply not sent yet** keeps the text. It waits in the app like any reply and the notification goes away once it is sent. |
| The server refuses it | A notification says **Reply not sent**; the text is in the app, with the reason. |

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

It has no database and stores none of this. Its log names a server's id when it gets a key, runs into
a limit or has a push refused by Apple or Google, never an address, a device token or a payload.

## A lost phone

Sign the app out from the Yuva app on another phone, under **Settings → Devices and apps**, or from any
browser: **Settings → Profile → Signed-in apps → Sign out** next to the phone. An owner or admin can also end it under **Settings → Connected apps**. **Sign out everywhere else** and removing a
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

The log has a line `push limit reached` for a server that sends too much, with its `server_id` and the `limit`,
at most once a minute for each server. With the limit `device from all servers` others may have caused it.
A server that stays under the limits appears only when it gets its key (`relay key given out`) and when Apple
or Google refuse a push.

Add the `server_id` to `YUVA_RELAY_BLOCKED` and restart the relay.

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
