# Yuva for Android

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
