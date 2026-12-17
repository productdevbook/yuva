# Yuva for Android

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

Push stays with your app. Yuva sends a `message.created` webhook to your backend; when
`data.contact.online` is false, your backend sends the push itself and puts the conversation's id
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

When the user taps a notification, Android starts your launcher activity with the `data` entries
as intent extras; pass them to `Yuva.handleNotification` and open that conversation:

```kotlin
val extras = intent.extras?.keySet()?.associateWith { intent.extras?.getString(it).orEmpty() }.orEmpty()
val conversationId = Yuva.handleNotification(extras)
```

In `FirebaseMessagingService.onMessageReceived`, `Yuva.handleNotification(message.data)` works the
same way. `YuvaConversationsView(client, openConversationId = conversationId)` opens the thread.
