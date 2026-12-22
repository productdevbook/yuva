# YuvaKit

## Help center

When the inbox has a published help center, `YuvaConversationsView` shows a Help center row above the
conversations (not when `section` is set). Open it from anywhere in your app, with or without a signed-in user:

```swift
YuvaHelpView(client: client)
YuvaHelpView(client: client, article: articleId)
YuvaHelpView(client: client, query: "refund")
```

Articles show in the device's language, or in the center's when it does not offer that one. Their HTML runs no
JavaScript and links open in the browser. For your own screens use `publicInbox()`, `help()`, `searchHelp`,
`helpCollection`, `helpArticle`, `rateHelpArticle` and `helpSearchClicked` on the client, and pass
`helpArticleId` to `startConversation` when the user writes from an article.

## App updates

Yuva's own screens tell the user about a newer version in the App Store. One line at the app's root
shows it at launch, before anyone has signed in:

```swift
ContentView().yuvaUpdatePrompt(client)
```

Below the app channel's minimum version the prompt covers the whole app until it is updated. The
Update button opens the App Store; pass `onUpdate` to handle it yourself. Without our screens, read
`client.updates.state` and call `check()`, `openStore()` and `dismiss()` on `client.updates`.

## Push notifications

Your app asks for permission and receives the pushes; the SDK has no notification code of its own.
There are two ways to send the reply push. Use one: with both, a reply can notify twice.

### Yuva sends the push

In the panel, give the app channel your APNs token key (and your FCM service account if you also
ship on Android) and turn its push setting on. Hand the SDK the device token:

```swift
func application(
    _ application: UIApplication,
    didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
) {
    Yuva.setPushToken(deviceToken)
}
```

Call `registerForRemoteNotifications()` at every launch, so the SDK gets the token each time.
`signOut()` removes the device; call it again once the next user is signed in. A client you drive
yourself has the same call, `client.setPushToken(deviceToken)`.

### Your backend sends the push

Leave the push setting off and do not call `setPushToken`. Add a `message.created` webhook. When
`data.message.direction` is `out`, `data.message.kind` is `message` and `data.contact.online` is
`false`, push to the user in `data.contact.external_ids`, with the conversation's id
(`data.message.conversation_id`) as `yuva_conversation_id`, a top-level key next to `aps`:

```json
{
  "aps": {
    "alert": { "title": "Acme Support", "body": "We have shipped a fix." },
    "sound": "default"
  },
  "yuva_conversation_id": "0192f0c4-6f1e-7b2a-9c1d-3e4f5a6b7c8d"
}
```

### Opening the conversation

Pushes from Yuva and from your backend carry the same key. When the user taps one, pass the
notification's `userInfo` to `Yuva.handleNotification` and open that conversation:

```swift
func userNotificationCenter(
    _ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse
) async {
    if let id = Yuva.handleNotification(response.notification.request.content.userInfo) {
        openConversationId = id
    }
}
```

`YuvaConversationsView(client:openConversationId:)` opens the thread when the binding is set.

## Privacy manifest

YuvaKit ships `PrivacyInfo.xcprivacy` in its resource bundle, and Xcode includes it in your app's privacy
report. It declares no tracking, `UserDefaults` access with reason `CA92.1`, and this data, linked to
the user and collected for app functionality: email address, customer support, other user content,
photos or videos, user ID, device ID and other diagnostic data. If your identity token carries `name`,
add Name to your app's own manifest and App Store answers. `YuvaAnalytics` has its own manifest.
