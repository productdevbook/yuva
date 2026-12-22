# Yuva for Android

## Unread badge

`client.unread.messages` is a `StateFlow<Int>` with the conversations that have a reply the user has not read:

```kotlin
val unread by client.unread.messages.collectAsState()
LaunchedEffect(client) { runCatching { client.start() } }
BadgedBox(badge = { if (unread > 0) Badge { Text("$unread") } }) { SupportIcon() }
```

It stays current while the app is in the foreground, without any Yuva screen open. When your push arrives, call
`client.unread.refresh()`. That never creates a visitor, and `signOut()` sets the number to 0.

## Help center

When the inbox has a published help center, `YuvaConversationsView` shows a Help center row above the
conversations (not when `section` is set). Open it from anywhere in your app, with or without a signed-in user:

```kotlin
YuvaHelpView(client)
YuvaHelpView(client, article = articleId)
YuvaHelpView(client, query = "refund", onClose = { finish() })
```

Articles show in the device's language, or in the center's when it does not offer that one. They open in the
system's `WebView` without JavaScript or file access, and links open in the browser. For your own screens use
`publicInbox()`, `help()`, `searchHelp`, `helpCollection`, `helpArticle`, `rateHelpArticle` and
`helpSearchClicked` on the client, and pass `helpArticleId` to `startConversation` when the user writes from an
article.

## AI agent

When an AI agent answers in the inbox, the ready screens label its messages "AI", say so before the first message of a
conversation with a link to your privacy page, and show "Talk to a person" while it is answering. If the inbox asks
for consent, they ask first who should answer. Nothing needs to be turned on in the app.

With your own UI, read `inbox.ai` before the first message, `ai` on a message's author and `aiHandling` on a
conversation, and send the user's choice:

```kotlin
val ai = client.publicInbox().ai
if (ai != null && ai.now && ai.askConsent) {
    // ask "AI agent or a person?"
}
client.startConversation(text, aiConsent = true)
client.askPerson(conversation.id)
```

`client.outbox.send` takes the same `askPerson` and `aiConsent`. Without `aiConsent`, an inbox that asks for consent
leaves the conversation to the team.

## What's new and roadmap

When the inbox has them published, `YuvaConversationsView` shows a What's new row with the number of unseen entries and a
Roadmap row next to the help center's. Both also open on their own, with or without a signed-in user:

```kotlin
YuvaWhatsNewView(client)
YuvaWhatsNewView(client, entry = entryId)
YuvaRoadmapView(client, onSignInRequired = { showSignIn() })
YuvaRoadmapView(client, idea = ideaId, onClose = { finish() })
```

`client.unread.whatsNew` is the number for your own badge. Everyone can read the roadmap; voting, suggesting and
replying need a user from your `identityToken`. Someone else is told to sign in, and `onSignInRequired` runs so you
can show your sign-in; call `identify()` after it. For your own screens use `whatsNew()`, `whatsNewEntry`,
`markWhatsNewSeen`, `roadmap()`, `ideas`, `idea`, `voteIdea`, `suggestIdea` and `replyToIdea` on the client.

## App updates

Yuva's own screens tell the user about a newer version. One line at the app's root, inside your
theme, shows it at launch, before anyone has signed in:

```kotlin
setContent {
    AppTheme {
        App()
        YuvaUpdatePrompt(client)
    }
}
```

Below the app channel's minimum version the prompt covers the app until it is updated. The Update
button opens the store page; pass `onUpdate` to handle it yourself, for example with Google's in-app
updates library, which the SDK does not include because of its license. Without our screens, collect
`client.updates.state` and call `check()`, `openStore()` and `dismiss()` on `client.updates`.

## Push notifications

Your app owns Firebase, the notification permission and the pushes; the SDK has no Firebase
dependency. There are two ways to send the reply push. Use one: with both, a reply can notify twice.

### Yuva sends the push

In the panel, give the app channel your FCM service account (and your APNs token key if you also
ship on iOS) and turn its push setting on. Hand the SDK the FCM token:

```kotlin
class AppMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) = Yuva.setPushToken(token)
}
```

The SDK does not keep the token across launches and `onNewToken` runs only when it changes, so
also pass the current one at every launch:

```kotlin
FirebaseMessaging.getInstance().token.addOnSuccessListener { Yuva.setPushToken(it) }
```

`signOut()` removes the device; run that line again once the next user is signed in. A client you
drive yourself has the same call, `client.setPushToken(token)`.

### Your backend sends the push

Leave the push setting off and do not call `setPushToken`. Add a `message.created` webhook. When
`data.message.direction` is `out`, `data.message.kind` is `message` and `data.contact.online` is
`false`, push to the user in `data.contact.external_ids`, with the conversation's id
(`data.message.conversation_id`) in the FCM message as the `data` entry `yuva_conversation_id`:

```json
{
  "message": {
    "token": "<device registration token>",
    "notification": { "title": "Acme Support", "body": "We have shipped a fix." },
    "data": { "yuva_conversation_id": "0192f0c4-6f1e-7b2a-9c1d-3e4f5a6b7c8d" }
  }
}
```

### Opening the conversation

Pushes from Yuva and from your backend carry the same entry. When the user taps a notification,
Android starts your launcher activity with the `data` entries as intent extras; pass them to `Yuva.handleNotification` and open that conversation:

```kotlin
val extras = intent.extras?.keySet()?.associateWith { intent.extras?.getString(it).orEmpty() }.orEmpty()
val conversationId = Yuva.handleNotification(extras)
```

In `FirebaseMessagingService.onMessageReceived`, `Yuva.handleNotification(message.data)` works the
same way. `YuvaConversationsView(client, openConversationId = conversationId)` opens the thread.
