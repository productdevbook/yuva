# Mobile SDKs

Native SDKs for iOS (SwiftUI) and Android (Jetpack Compose) give your app a conversation list, a
thread with attachments, a feedback form, your help center, What's new and roadmap, and an unread count.

This page is about the SDKs for your own app. The apps your team answers from are [Member apps](member-apps.md).

## 1. Create an app channel

In the panel: Settings → the inbox → Channels → App. Copy the channel's public key (`yuva_pk_…`);
it ships inside your app and is not a secret. For signed-in users, your backend returns an
[identity token](identity.md).

## 2. iOS

Requires iOS 17 or macOS 14. In Xcode, File → Add Package Dependencies… →
`https://github.com/productdevbook/yuva.git`, product `YuvaKit`.

```swift
import YuvaKit

let yuva = YuvaClient(configuration: YuvaConfiguration(
    serverURL: URL(string: "https://support.example.com")!,
    channelKey: "yuva_pk_xxxxxxxxxxxxxxxx",
    identityToken: { try await MyAPI.yuvaIdentityToken() }
))

YuvaConversationsView(client: yuva, openConversationId: $openConversationId)
```

## 3. Android

Requires minSdk 26. Add `maven("https://jitpack.io")` to your repositories and the release tag as
the version (a new tag takes JitPack a few minutes to build):

```kotlin
implementation("com.github.productdevbook:yuva:v0.8.0")
```

```kotlin
val yuva = YuvaClient(context, YuvaConfiguration(
    serverUrl = "https://support.example.com",
    channelKey = "yuva_pk_xxxxxxxxxxxxxxxx",
    identityToken = { myApi.yuvaIdentityToken() },
))

YuvaConversationsView(client = yuva, openConversationId = conversationId, onClose = { finish() })
```

Imports: `dev.yuva` for the client, `dev.yuva.ui` for the views.

On both platforms, call `identify()` after the user signs in and `signOut()` after they sign out.

## 4. Push notifications

Your backend sends pushes; Yuva tells it when.

1. Add a [webhook](webhooks.md) for `message.created`.
2. When `data.message.direction` is `out`, `data.message.kind` is `message` and
   `data.contact.online` is `false`, push to the user in `data.contact.external_ids`.
3. Put `data.message.conversation_id` in the push as `yuva_conversation_id` (APNs: next to `aps`;
   FCM: in `data`).

When the user taps it, `Yuva.handleNotification(...)` returns the conversation id; pass it to
`YuvaConversationsView` as `openConversationId`.

```swift
let id = Yuva.handleNotification(response.notification.request.content.userInfo)
```

### Push sent by Yuva

Instead of the webhook, Yuva can send the reply push itself when the `app` channel has APNs and FCM
credentials and its push setting is on. The app only hands the SDK its device token; the SDK has no
Firebase dependency.

```swift
func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
    Yuva.setPushToken(deviceToken)
}
```

```kotlin
class AppMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) = Yuva.setPushToken(token)
}
```

The SDK registers the token for the current session at start, again when the token changes and
after `identify()`, and retries quietly when the network fails. `signOut()` removes the device, and
no push reaches it until the app calls `setPushToken` again. The same calls exist on the client
(`yuva.setPushToken(...)`). An app that never calls `setPushToken` keeps sending its own pushes.
The push carries `yuva_conversation_id` like a host-sent one, so `Yuva.handleNotification(...)` opens
the conversation.

### Unread badge

`client.unread` counts what the user has not read: `messages` is the number of conversations with a reply not
read, `whatsNew` the number of new [What's new](whats-new.md) entries.

```swift
Text("\(yuva.unread.messages)")          // observable, updates by itself
await yuva.unread.refresh()              // when your push arrives
```

```kotlin
val messages by yuva.unread.messages.collectAsState()   // StateFlow<Int>
yuva.unread.refresh()                                   // in a coroutine, when your push arrives
```

While the app is in the foreground and the user has a session, the count moves live. Reading a count never
creates a visitor, and `signOut()` sets both to 0. The What's new mark is kept on the device; before the user
has opened anything, entries of the last 30 days count, and at most 10 are counted.

## 5. Newsletter subscriptions

Signed-in users can manage [mailing list](lists.md) subscriptions in your app. The session must be
identified (an identity token); anonymous sessions get `identity_required`. Other errors:
`no_email` (the user has no e-mail address) and `not_found` (unknown list).

`subscribe` returns `subscribed`, or `pending` when a confirmation e-mail was sent (double opt-in).
`consentText` is the label the person agreed to, for example the text next to your switch; it is
stored with the consent record.

```swift
let lists = try await yuva.subscriptions()
let state = try await yuva.subscribe(listId: list.id, consentText: "Send me product news")
try await yuva.unsubscribe(listId: list.id)
```

```kotlin
val lists = yuva.subscriptions()
val state = yuva.subscribe(list.id, "Send me product news")
yuva.unsubscribe(list.id)
```

## 6. App updates

When a newer version of your app is in the store, people on an older one see a short message with
"Update" and "Later". "Later" hides it until the next version comes out. Below a minimum version you
set, they see a full-screen message with only "Update" and cannot use the app until they update. The
message is on by default, but Yuva has to know the newest version:

- **iOS**: add the App Store link of your app (`https://apps.apple.com/…/id123456789`) to the app
  channel's settings under App updates. Without it, Yuva looks for the bundle ID from the push
  settings in the US App Store. Yuva reads the version from the App Store every few hours.
- **Android**: Google Play has no public version lookup. Type the version on Google Play into the
  same settings after each release.

The same settings hold the switch for the message, your own message text per language (empty uses
the SDK's own, in the user's language) and the two minimum versions. A minimum version locks out
everyone below it, so Yuva refuses one above the newest version it knows. Minimum versions are
written to the audit log.

One line at the root of your app shows the message at launch, before anyone has signed in. Yuva's own
views (`YuvaConversationsView`) show it too, never twice at once.

```swift
ContentView().yuvaUpdatePrompt(yuva)
```

```kotlin
setContent {
    AppTheme {
        App()
        YuvaUpdatePrompt(yuva)
    }
}
```

Without Yuva's screens, read `yuva.updates.state` (`none`, `available` or `required`, each with the
newest version and your message) and call `check()`, `openStore()` and `dismiss()` on `yuva.updates`.
On Android, `state` is a `StateFlow`.

The Update button opens the App Store (iOS) or the Play Store page of your app (Android). To handle
it yourself, pass `onUpdate`, for example to start Google Play's in-app update. The SDK does not
include Google's library (its license is not an open-source one); add `com.google.android.play:app-update`
to your app and call it from `onUpdate`:

```kotlin
YuvaUpdatePrompt(yuva, onUpdate = { startPlayInAppUpdate() })
```

Good to know:

- The SDK checks at launch and when the app returns to the foreground, at most once an hour. It
  needs no session and no signed-in user.
- Only app versions built with an SDK that has this feature show it. Older builds in the field stay
  as they are.
- If Yuva cannot be reached or answers with an error, nothing is shown and nobody is blocked.
  A required update is not remembered across launches.
- On iOS the message is not shown when the newest version needs a newer iOS than the device has.

## Reference

### Views

| View | Shows |
|---|---|
| `YuvaConversationsView` | The user's conversations; opens and starts threads. Messages and Feedback as tabs, or one of them alone with `section` (`.messages` / `.feedback`, Kotlin `YuvaConversationsSection.MESSAGES` / `FEEDBACK`); the Feedback section's + opens the feedback form. |
| `YuvaThreadView` (iOS) | One thread. |
| `YuvaHelpView` | The inbox's [help center](help-center.md): search, collections and articles. Opens one article with `article` (its id) or a search with `query`. Needs no signed-in user. On Android `onClose` adds a close button. |
| `YuvaWhatsNewView` | The inbox's [What's new](whats-new.md) entries, newest first; opens one with `entry` (its id). Needs no signed-in user. |
| `YuvaRoadmapView` | The inbox's [roadmap board](roadmap-board.md): ideas by stage and votes, replies and Suggest; opens one idea with `idea`. Voting and suggesting need an identified user; others are told to sign in, and `onSignInRequired` lets your app start its sign-in. |
| `YuvaFeedbackView` | Feedback with a category, optional screenshots or files and device details. Takes `screen` and `onDone`. |

Closed conversations show a rating card when the inbox asks for ratings.

The + button of the thread and the attach button of the feedback form offer Photos and Files; the file picker
shows only the types the app channel allows, and with images alone allowed the button opens the photos
directly. Up to 10 files go with one message. A file that is too large or of another type is refused before it
is loaded. Files your team sends open in Quick Look (iOS, with sharing) or in the phone's own viewer (Android).
Opened files and pictures stay in the app's temporary storage, outside device backups, until `signOut()` or
until `identify()` starts a session for another user; both delete them.

A message the user sends without a connection is kept on the device and sent when the app is open and online
again, also after the thread was left or the app restarted. It shows "Waiting to send" in the thread and in the
list; one the server refuses shows "Not sent" with the reason, Try again and Delete. Nothing is sent while the app
is not running. Unsent messages and the text left in the composer are kept in the app's private storage, outside
device backups; `signOut()` and another user's `identify()` delete them.

When nobody is available, the thread asks an anonymous user for an e-mail address after their first message.
Yuva mails a confirmation link to it, and once the address is confirmed, replies the user has not read reach
them by e-mail too. The card then shows whether the link was sent, could not be delivered or was confirmed,
and lets them change the address or send the link again. Users with an identity token are never asked: put
their `email` in the [token](identity.md).

Asking is on for every app channel. To turn it off, switch off Ask for e-mail in the app channel's settings, or
set `ask_email_offline` to false on the channel through the API or the [MCP tool](mcp.md) `update_app_channel`:

```sh
curl -X PATCH https://support.example.com/v1/channels/$CHANNEL_ID \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"app": {"ask_email_offline": false}}'
```

The key needs the scope `inboxes:manage`. While it is off, `setContactEmail` fails with `403`.

`YuvaConversationsView` shows rows for Help center, What's new (with its unread count) and Roadmap above the
conversations, each when the inbox has a published [help center](help-center.md), [What's new](whats-new.md) or
public [roadmap board](roadmap-board.md), and only while no `section` is set. People search and read articles in their device's language,
or in the center's when it does not offer that one, and answer "Was this helpful?". "Message us" under an article
starts a conversation that tells your team which article was read. Articles your team sends as cards open inside
the app. Links in an article open in the browser, and scripts in it never run.

A message a member removed shows as "This message was removed" in the thread and in the list preview. Its
`redacted` is true with an empty text, and `events()` sends `YuvaEvent.messageRedacted(message)` (Kotlin
`YuvaEvent.MessageRedacted(message)`).

### AI agent

Where the app channel's [AI agent](ai-agent.md) answers by itself, `YuvaThreadView` marks its messages "AI", says "An
AI agent answers first.", asks for consent when the inbox requires it and offers "Talk to a person". For your own screens:
`YuvaInbox.ai` (name, whether it answers now, `askConsent`, privacy link), `YuvaConversation.aiHandling`, the
`askPerson` and `aiConsent` flags of the send calls and `askPerson(...)`.

Swift: `YuvaEvent.conversationUpdated` has a new last value, `aiHandling: Bool?`. A `switch` that names every value of
this case needs it.

### Shake to send feedback

Opt-in. One call turns it on; shaking the device then captures a screenshot of the current screen,
asks "Send feedback?" and opens the feedback form with the screenshot and a `screen` value.

```swift
Yuva.enableShakeToFeedback(client: client, screen: { currentRouteName }, isEnabled: { settings.shakeFeedback })
Yuva.disableShakeToFeedback()
```

```kotlin
Yuva.enableShakeToFeedback(application, client, screen = { currentRoute }, isEnabled = { prefs.shake })
Yuva.disableShakeToFeedback()
```

- `screen` returns the value stored with the feedback, for example your current route name. Without
  it the SDK uses the top view controller's class name (iOS) or the activity name (Android).
- `isEnabled` is asked at every shake; return `false` to ignore it, for example from a setting.
- Nothing happens while a text field has focus (iOS uses shake for Undo there; on Android while the
  keyboard is up), while `YuvaFeedbackView` or `YuvaConversationsView` is showing, or when
  `isEnabled` returns `false`.
- iOS hooks `motionShake` on the app's windows. Android listens to the accelerometer while an
  activity of your app is in the foreground and shows the confirmation and form in an SDK activity;
  pass `theme` (a composable wrapping its content, for example your app theme) to use your own
  Material theme there.
- Call it again with a new client after `signOut()` or when you replace the client.

### App Store privacy

`YuvaKit` bundles a privacy manifest (`PrivacyInfo.xcprivacy`) that Xcode includes in your app's privacy
report. It declares no tracking and the `UserDefaults` access the SDK needs, with reason `CA92.1`. In App
Store Connect, answer **No** to tracking and **Data Linked to You**, purpose **App Functionality**, for:

| Data type | What it is |
|---|---|
| Email Address | The address in your identity token or the one the user leaves |
| Customer Support, Other User Content | Messages, feedback and attached files |
| Photos or Videos | Attached pictures and screenshots |
| User ID | Your user's id from the identity token |
| Device ID | The random installation and visitor ids, and the push token |
| Other Diagnostic Data | App version, OS and device model |

If your identity token carries `name`, add **Name** to your app's own manifest and answers.
`YuvaAnalytics` has [its own manifest](analytics-apps.md#app-store).

### Client

| Member | Meaning |
|---|---|
| `serverURL` (Android `serverUrl`), `channelKey` | Your server and the app channel's key. |
| `identityToken` | Returns a token, or `nil` / `null` for anonymous. |
| `maxAttachmentSize` | Largest upload, default 25 MiB. An app channel can set lower [attachment limits](configuration.md#attachments-and-storage); the SDKs read them (`YuvaInbox.attachments`) and refuse a file over them before uploading, with the same `413` or `415` error the server gives. |
| `sendsClientInfo` | Default `true`: the app version and build, OS, device, locales and time zone go with the session and every message as [app and device details](headless.md), shown to your team on the conversation and contact. `false` sends none. |
| `start()`, `identify()`, `signOut()` | Session. |
| `conversations()`, `messages(...)` | Read, paged. |
| `startConversation(...)`, `sendMessage(...)` | Write, with optional attachments. `startConversation` also takes `helpArticleId`, the article the user came from. |
| `outbox` | Messages that survive being offline, for your own screens; `startConversation` and `sendMessage` throw instead. `send(conversationId:body:attachments:)` stores and sends, `pending(conversationId:)` lists what is not sent yet with its `state` (`sending`, `queued`, `failed`) and `error`, `retry(clientId:)` and `discard(clientId:)` act on one, `draft(conversationId:)` and `setDraft(conversationId:text:)` keep unsent text for 30 days. Without a `conversationId` they mean the conversation the first message will start. `YuvaEvent.outboxChanged(conversationId)` (Kotlin `YuvaEvent.OutboxChanged`) tells you when to read again. `send` throws `outbox_full` over 50 messages or 100 MiB. |
| `upload(contentsOf: url)` (Android `upload(uri)`) | Makes an attachment (`YuvaUpload`) from a file the user picked. Checks its type and size first and throws the server's `413 attachment_too_large` or `415 attachment_type_not_allowed` without loading it. |
| `sendFeedback(YuvaFeedback(...))` | Feedback. |
| `rate(conversationId, rating, comment)` | When `canRate` is true. |
| `setContactEmail(email)` | Leaves an address for replies and mails the confirmation link, for your own screens: ask when `YuvaInbox.askEmailOffline` is true. `YuvaContact.emailConfirmation` (`email`, `state`, `expiresAt`) says where the link stands, and `YuvaEvent.contactUpdated(contact)` (Kotlin `YuvaEvent.ContactUpdated`) when that changes. Errors: `400` for an invalid address, `403` when the channel does not ask, `429` for too many attempts. |
| `publicInbox()` | The inbox's settings without a session; `help` is set when it has a published help center. |
| `help()`, `searchHelp(query:)`, `helpCollection(id:)`, `helpArticle(id:)` | Read the help center for your own screens, without a session. `locale` defaults to the device's language. Pass `final: true` to `searchHelp` once the user has finished typing, so the search counts in the report. Without a published center they throw `help_off`. |
| `rateHelpArticle(id:rating:)`, `helpSearchClicked(query:articleId:)` | Send a Yes or No, with the earlier answer as `previous` when it changes, and the result a user opened. Pass the article's own `locale`. |
| `YuvaMessage.cards` | The articles sent with a message: `title`, `excerpt`, `url` and `articleId`. |
| `events()` | Live updates (`AsyncStream` / `SharedFlow`). |
| `unread` | The [unread counts](#unread-badge). |
| `whatsNew(locale:, cursor:)`, `whatsNewEntry(id:)`, `markWhatsNewSeen(publishedAt)` | Read What's new for your own screens, without a session, and mark it read. |
| `roadmap()`, `ideas(stage:, query:, sort:, cursor:)`, `idea(id:)` | Read the public roadmap board. |
| `suggestIdea(title:, body:)`, `replyToIdea(id:, body:)`, `voteIdea(idea, voted:)` | Write on it. They need an identified user (`canJoinRoadmap`), else `403 sign_in_required`. |
| `subscriptions()`, `subscribe(listId, consentText)`, `unsubscribe(listId)` | Newsletter subscriptions of the signed-in user. |

Feedback from your own backend, without the SDK: `POST /v1/feedback` with an API key holding
`feedback:write`.
