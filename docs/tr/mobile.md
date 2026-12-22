# Mobil SDK'lar

iOS (SwiftUI) ve Android (Jetpack Compose) için yerel SDK'lar uygulamanıza bir konuşma listesi, ek
gönderilebilen bir konuşma akışı, bir geri bildirim formu, yardım merkeziniz, Yenilikler ve yol haritanız ile
bir okunmamış sayacı ekler.

Bu sayfa kendi uygulamanıza eklediğiniz SDK'ları anlatır. Ekibinizin yanıt verdiği uygulamalar [Üye uygulamaları](member-apps.md) sayfasındadır.

## 1. Uygulama kanalı oluşturun

Panelde: Ayarlar → gelen kutusu → Müşteriler nereden yazıyor → Mobil uygulama. Kanalın genel
anahtarını (`yuva_pk_…`) kopyalayın; uygulamanızın içinde dağıtılır ve gizli değildir. Oturum açmış
kullanıcılar için backend'iniz bir [kimlik token'ı](identity.md) döndürür.

## 2. iOS

iOS 17 ya da macOS 14 gerekir. Xcode'da File → Add Package Dependencies… →
`https://github.com/productdevbook/yuva.git`, ürün `YuvaKit`.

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

minSdk 26 gerekir. Repository'lerinize `maven("https://jitpack.io")` ekleyin ve sürüm olarak
release etiketini kullanın (JitPack'in yeni bir etiketi derlemesi birkaç dakika sürer):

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

Import'lar: istemci için `dev.yuva`, görünümler için `dev.yuva.ui`.

İki platformda da kullanıcı giriş yaptıktan sonra `identify()`, çıkış yaptıktan sonra `signOut()`
çağırın.

## 4. Anlık bildirimler

Push'ları backend'iniz gönderir; ne zaman göndereceğini Yuva söyler.

1. `message.created` için bir [webhook](webhooks.md) ekleyin.
2. `data.message.direction` `out`, `data.message.kind` `message` ve `data.contact.online` `false`
   olduğunda, `data.contact.external_ids` içindeki kullanıcıya push gönderin.
3. `data.message.conversation_id` değerini push'a `yuva_conversation_id` olarak koyun (APNs: `aps`'in
   yanına; FCM: `data` içine).

Kullanıcı bildirime dokunduğunda `Yuva.handleNotification(...)` konuşma id'sini döndürür; bunu
`YuvaConversationsView`'a `openConversationId` olarak verin.

```swift
let id = Yuva.handleNotification(response.notification.request.content.userInfo)
```

### Yuva'nın gönderdiği push

Webhook yerine, `app` kanalında APNs ve FCM kimlik bilgileri tanımlı ve push ayarı açıksa cevap
push'unu Yuva kendisi gönderebilir. Uygulama SDK'ya yalnızca cihaz token'ını verir; SDK'nın Firebase
bağımlılığı yoktur.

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

SDK token'ı başlangıçta, token değiştiğinde ve `identify()` sonrasında geçerli oturum için kaydeder;
ağ hatasında sessizce yeniden dener. `signOut()` cihazı siler; uygulama `setPushToken`'ı yeniden
çağırana kadar cihaza push gitmez. Aynı çağrılar istemcide de vardır (`yuva.setPushToken(...)`).
`setPushToken` hiç çağırmayan uygulama kendi push'larını göndermeye devam eder. Push, host'un
gönderdiği gibi `yuva_conversation_id` taşır; `Yuva.handleNotification(...)` konuşmayı açar.

### Okunmamış rozeti

`client.unread` kullanıcının okumadıklarını sayar: `messages` okunmamış yanıtı olan konuşma sayısı,
`whatsNew` ise yeni [Yenilikler](whats-new.md) kayıtlarının sayısıdır.

```swift
Text("\(yuva.unread.messages)")          // gözlemlenebilir, kendiliğinden güncellenir
await yuva.unread.refresh()              // bildiriminiz geldiğinde
```

```kotlin
val messages by yuva.unread.messages.collectAsState()   // StateFlow<Int>
yuva.unread.refresh()                                   // bir coroutine içinde, bildiriminiz geldiğinde
```

Uygulama ön plandayken ve kullanıcının oturumu varken sayaç canlı değişir. Sayacı okumak hiçbir zaman ziyaretçi
oluşturmaz; `signOut()` ikisini de 0 yapar. Yenilikler işareti cihazda tutulur; kullanıcı henüz hiçbir şey
açmadıysa son 30 günün kayıtları sayılır ve en çok 10 tanesi sayılır.

## 5. Bülten abonelikleri

Oturum açmış kullanıcılar uygulamanızda [e-posta listesi](lists.md) aboneliklerini yönetebilir.
Oturum kimliklendirilmiş olmalı (kimlik belirteci); anonim oturum `identity_required` alır. Diğer
hatalar: `no_email` (kullanıcının e-posta adresi yok) ve `not_found` (bilinmeyen liste).

`subscribe`, `subscribed` döndürür; onay e-postası gönderildiyse (çift onay) `pending` döndürür.
`consentText`, kişinin kabul ettiği metindir, örneğin anahtarın yanındaki yazı; onay kaydıyla birlikte
saklanır.

```swift
let lists = try await yuva.subscriptions()
let state = try await yuva.subscribe(listId: list.id, consentText: "Ürün haberlerini gönderin")
try await yuva.unsubscribe(listId: list.id)
```

```kotlin
val lists = yuva.subscriptions()
val state = yuva.subscribe(list.id, "Ürün haberlerini gönderin")
yuva.unsubscribe(list.id)
```

## 6. Uygulama güncellemeleri

Mağazada uygulamanızın daha yeni bir sürümü olduğunda, eski sürümü kullananlar "Güncelle" ve "Daha sonra"
düğmeli kısa bir mesaj görür. "Daha sonra" mesajı bir sonraki sürüm çıkana kadar gizler. Sizin belirlediğiniz
en düşük sürümün altındakiler ise yalnızca "Güncelle" düğmesi olan tam ekran bir mesaj görür ve
güncelleyene kadar uygulamayı kullanamaz. Mesaj varsayılan olarak açıktır, ancak Yuva'nın en yeni sürümü
bilmesi gerekir:

- **iOS**: Uygulama kanalının ayarlarında Uygulama güncellemeleri bölümüne uygulamanızın App Store
  bağlantısını (`https://apps.apple.com/…/id123456789`) ekleyin. Bağlantı yoksa Yuva, push ayarlarındaki
  paket kimliğini ABD App Store'unda arar. Yuva sürümü birkaç saatte bir App Store'dan okur.
- **Android**: Google Play'in herkese açık bir sürüm sorgusu yoktur. Her yayından sonra Google Play'deki
  sürümü aynı ayarlara elle yazın.

Aynı ayarlarda mesajın anahtarı, dil başına kendi mesaj metniniz (boşsa SDK'nın kendi metni, kullanıcının
dilinde gösterilir) ve iki en düşük sürüm bulunur. En düşük sürüm, altındaki herkesi dışarıda bırakır;
bu yüzden Yuva, bildiği en yeni sürümün üzerindeki bir değeri reddeder. En düşük sürümler denetim
kaydına yazılır.

Uygulamanızın kökündeki tek bir satır, mesajı açılışta, kimse giriş yapmadan önce gösterir. Yuva'nın kendi
görünümleri (`YuvaConversationsView`) de gösterir; ikisi aynı anda asla görünmez.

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

Yuva'nın ekranları olmadan, `yuva.updates.state` değerini okuyun (`none`, `available` veya `required`;
her biri en yeni sürümü ve mesajınızı taşır) ve `yuva.updates` üzerinde `check()`, `openStore()` ve
`dismiss()` çağırın. Android'de `state` bir `StateFlow`'dur.

Güncelle düğmesi App Store'u (iOS) veya uygulamanızın Play Store sayfasını (Android) açar. Bunu kendiniz
yönetmek için `onUpdate` verin; örneğin Google Play'in uygulama içi güncellemesini başlatmak için. SDK,
lisansı açık kaynak olmadığından Google'ın kütüphanesini içermez; `com.google.android.play:app-update`
bağımlılığını uygulamanıza ekleyin ve `onUpdate` içinden çağırın:

```kotlin
YuvaUpdatePrompt(yuva, onUpdate = { startPlayInAppUpdate() })
```

Bilmeniz gerekenler:

- SDK açılışta ve uygulama ön plana döndüğünde, saatte en çok bir kez kontrol eder. Oturum ya da
  giriş yapmış kullanıcı gerekmez.
- Mesajı yalnızca bu özelliğe sahip bir SDK ile hazırlanmış uygulama sürümleri gösterir. Sahadaki eski
  sürümler olduğu gibi kalır.
- Yuva'ya ulaşılamazsa ya da hata dönerse hiçbir şey gösterilmez ve kimse engellenmez. Zorunlu güncelleme
  açılışlar arasında hatırlanmaz.
- iOS'ta, en yeni sürüm cihazdakinden daha yeni bir iOS gerektiriyorsa mesaj gösterilmez.

## Başvuru

### Görünümler

| Görünüm | Gösterdiği |
|---|---|
| `YuvaConversationsView` | Kullanıcının konuşmaları; akışları açar ve yenisini başlatır. |
| `YuvaThreadView` (iOS) | Tek bir konuşma akışı. |
| `YuvaHelpView` | Gelen kutusunun [yardım merkezi](help-center.md): arama, koleksiyonlar ve makaleler. `article` (makalenin id'si) ile tek bir makaleyi, `query` ile bir aramayı açar. Oturum açmış kullanıcı gerekmez. Android'de `onClose` bir kapatma düğmesi ekler. |
| `YuvaWhatsNewView` | Gelen kutusunun [Yenilikler](whats-new.md) kayıtları, en yenisi önce; `entry` (kaydın id'si) ile tekini açar. Oturum açmış kullanıcı gerekmez. |
| `YuvaRoadmapView` | Gelen kutusunun [yol haritası panosu](roadmap-board.md): aşamalara ve oylara göre fikirler, yanıtlar ve Öner; `idea` ile tek bir fikri açar. Oy vermek ve fikir önermek için kimliği doğrulanmış kullanıcı gerekir; diğerlerine giriş yapmaları söylenir ve `onSignInRequired` ile uygulamanız kendi girişini başlatabilir. |
| `YuvaFeedbackView` | Kategori, isteğe bağlı ekran görüntüleri ya da dosyalar ve cihaz bilgileriyle geri bildirim. `screen` ve `onDone` alır. |

Gelen kutusu değerlendirme istiyorsa kapalı konuşmalarda bir değerlendirme kartı görünür.

Konuşmadaki + düğmesi ve geri bildirim formundaki ekleme düğmesi Fotoğraflar ve Dosyalar'ı sunar; dosya seçici
yalnızca uygulama kanalının izin verdiği türleri gösterir, yalnızca görsellere izin varsa düğme doğrudan
fotoğrafları açar. Bir mesaja en fazla 10 dosya eklenir. Çok büyük ya da izin verilmeyen türdeki bir dosya
yüklenmeden önce reddedilir. Ekibinizin gönderdiği dosyalar Quick Look'ta (iOS, paylaşma ile) ya da telefonun
kendi görüntüleyicisinde (Android) açılır. Açılan dosyalar ve görseller, cihaz yedeklerinin dışında, uygulamanın
geçici alanında kalır; `signOut()` ve başka bir kullanıcı için oturum başlatan `identify()` bunları siler.

Kullanıcının bağlantı yokken gönderdiği mesaj cihazda tutulur ve uygulama yeniden açık ve çevrimiçi
olduğunda gönderilir; konuşmadan çıkılmış ya da uygulama yeniden başlatılmış olsa da. Mesaj konuşmada ve listede
"Gönderilmeyi bekliyor" olarak görünür; sunucunun reddettiği mesaj "Gönderilemedi" yazısı, nedeni, Tekrar dene ve
Sil ile görünür. Uygulama çalışmıyorken hiçbir şey gönderilmez. Gönderilmemiş mesajlar ve yazma alanında kalan
metin, cihaz yedeklerinin dışında, uygulamanın özel alanında tutulur; `signOut()` ve başka bir kullanıcının
`identify()` çağrısı bunları siler.

Müsait kimse yoksa konuşma ekranı, anonim kullanıcıdan ilk mesajından sonra bir e-posta adresi ister. Yuva bu
adrese bir onay bağlantısı gönderir; adres onaylanınca kullanıcının okumadığı yanıtlar ona e-postayla da ulaşır.
Kart daha sonra bağlantının gönderildiğini, teslim edilemediğini ya da onaylandığını gösterir; kullanıcı adresi
değiştirebilir veya bağlantıyı tekrar gönderebilir. Kimlik token'ı olan kullanıcılara hiç sorulmaz: onların
`email` değerini [token'a](identity.md) koyun.

Adres isteme her uygulama kanalında açıktır. Kapatmak için uygulama kanalının ayarlarında E-posta iste
seçeneğini kapatın ya da kanalda `ask_email_offline` değerini API'den veya
`update_app_channel` [MCP aracıyla](mcp.md) false yapın:

```sh
curl -X PATCH https://support.example.com/v1/channels/$CHANNEL_ID \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"app": {"ask_email_offline": false}}'
```

Anahtarın `inboxes:manage` kapsamı olmalıdır. Kapalıyken `setContactEmail` `403` hatası verir.

`section` verilmemişse `YuvaConversationsView` konuşmaların üstünde Yardım merkezi, Yenilikler (okunmamış
sayısıyla) ve Yol haritası satırlarını gösterir; her biri gelen kutusunda yayımlanmış bir
[yardım merkezi](help-center.md), [Yenilikler](whats-new.md) ya da herkese açık bir
[yol haritası panosu](roadmap-board.md) varsa görünür. Kullanıcılar makaleleri cihazın
dilinde, merkez o dili sunmuyorsa merkezin dilinde arar ve okur, makalenin yararlı olup olmadığını yanıtlar.
Makalenin altındaki "Bize yazın", ekibinize hangi makalenin okunduğunu bildiren bir konuşma başlatır. Ekibinizin
kart olarak gönderdiği makaleler uygulamanın içinde açılır. Makaledeki bağlantılar tarayıcıda açılır, içindeki
betikler hiçbir zaman çalışmaz.

Bir üyenin kaldırdığı mesaj, konuşmada ve liste önizlemesinde "Bu mesaj kaldırıldı" olarak görünür. `redacted`
değeri true, metin boştur; `events()` `YuvaEvent.messageRedacted(message)` gönderir (Kotlin
`YuvaEvent.MessageRedacted(message)`).

### Yapay zekâ temsilcisi

Uygulama kanalında [yapay zekâ temsilcisi](ai-agent.md) kendisi yanıtlıyorsa `YuvaThreadView` mesajlarını "Yapay zekâ"
diye işaretler, "Önce yapay zekâ temsilcisi yanıtlar." der, gelen kutusu istiyorsa onay sorar ve "Bir kişiyle görüş"
sunar. Kendi ekranlarınız için: `YuvaInbox.ai` (ad, şu an yanıtlayıp yanıtlamadığı, `askConsent`, gizlilik bağlantısı),
`YuvaConversation.aiHandling`, gönderme çağrılarının `askPerson` ve `aiConsent` seçenekleri ve `askPerson(...)`.

Swift: `YuvaEvent.conversationUpdated` durumuna son değer olarak `aiHandling: Bool?` eklendi. Bu durumun her değerini
adlandıran bir `switch` bunu da almalıdır.

### Sallayarak geri bildirim gönderme

İsteğe bağlıdır. Tek bir çağrı açar; cihaz sallandığında SDK o anki ekranın ekran görüntüsünü alır,
"Geri bildirim gönderilsin mi?" diye sorar ve geri bildirim formunu ekran görüntüsü ile bir `screen`
değeriyle açar.

```swift
Yuva.enableShakeToFeedback(client: client, screen: { currentRouteName }, isEnabled: { settings.shakeFeedback })
Yuva.disableShakeToFeedback()
```

```kotlin
Yuva.enableShakeToFeedback(application, client, screen = { currentRoute }, isEnabled = { prefs.shake })
Yuva.disableShakeToFeedback()
```

- `screen`, geri bildirimle birlikte saklanan değeri döndürür; örneğin mevcut rota adınız. Verilmezse
  SDK en üstteki view controller'ın sınıf adını (iOS) ya da activity adını (Android) kullanır.
- `isEnabled` her sallamada sorulur; yok saymak için `false` döndürün, örneğin bir ayardan.
- Şu durumlarda hiçbir şey olmaz: bir metin alanı odaktayken (iOS bunun için sallamayı Geri Al olarak
  kullanır; Android'de klavye açıkken), `YuvaFeedbackView` ya da `YuvaConversationsView` görünürken
  veya `isEnabled` `false` döndürürken.
- iOS, uygulamanın pencerelerinde `motionShake` olayını dinler. Android, uygulamanızın bir activity'si
  ön plandayken ivmeölçeri dinler; onay ve form bir SDK activity'sinde gösterilir. Kendi Material
  temanızı kullanmak için `theme` verin (içeriği saran bir composable, örneğin uygulama temanız).
- `signOut()` sonrasında ya da istemciyi değiştirdiğinizde yeni istemciyle tekrar çağırın.

### App Store gizliliği

`YuvaKit`, Xcode'un uygulamanızın gizlilik raporuna kattığı bir gizlilik manifestosu
(`PrivacyInfo.xcprivacy`) içerir. Manifesto izleme olmadığını ve SDK'nın ihtiyaç duyduğu `UserDefaults`
erişimini `CA92.1` nedeniyle bildirir. App Store Connect'te izleme için **No**, aşağıdakiler için
**App Functionality** amacıyla **Data Linked to You** yanıtını verin:

| Veri türü | Ne olduğu |
|---|---|
| Email Address | Kimlik token'ınızdaki ya da kullanıcının bıraktığı adres |
| Customer Support, Other User Content | Mesajlar, geri bildirimler ve eklenen dosyalar |
| Photos or Videos | Eklenen resimler ve ekran görüntüleri |
| User ID | Kimlik token'ındaki kullanıcı kimliği |
| Device ID | Rastgele kurulum ve ziyaretçi kimlikleri ile push token'ı |
| Other Diagnostic Data | Uygulama sürümü, işletim sistemi ve cihaz modeli |

Kimlik token'ınız `name` taşıyorsa uygulamanızın kendi manifestosuna ve yanıtlarına **Name** ekleyin.
`YuvaAnalytics`'in [kendi manifestosu](analytics-apps.md#app-store) vardır.

### Yuva istemcisi

| Üye | Anlamı |
|---|---|
| `serverURL` (Android'de `serverUrl`), `channelKey` | Sunucunuz ve uygulama kanalının anahtarı. |
| `identityToken` | Bir token döndürür, anonim için `nil` / `null`. |
| `maxAttachmentSize` | En büyük yükleme, varsayılan 25 MiB. Bir uygulama kanalı daha düşük [ek sınırları](configuration.md#ekler-ve-depolama) belirleyebilir; SDK'lar bunları okur (`YuvaInbox.attachments`) ve aşan dosyayı yüklemeden önce, sunucununkiyle aynı `413` veya `415` hatasıyla reddeder. |
| `sendsClientInfo` | Varsayılan `true`: uygulama sürümü ve derlemesi, işletim sistemi, cihaz, diller ve saat dilimi oturumla ve her mesajla [uygulama ve cihaz bilgileri](headless.md) olarak gider; ekibiniz bunları konuşmada ve kişide görür. `false` hiçbirini göndermez. |
| `start()`, `identify()`, `signOut()` | Oturum. |
| `conversations()`, `messages(...)` | Sayfalı okuma. |
| `startConversation(...)`, `sendMessage(...)` | İsteğe bağlı eklerle yazma. `startConversation`, kullanıcının geldiği makaleyi `helpArticleId` ile de alır. |
| `outbox` | Çevrimdışıyken kaybolmayan mesajlar; kendi ekranlarınız içindir, `startConversation` ve `sendMessage` ise hata fırlatır. `send(conversationId:body:attachments:)` saklar ve gönderir, `pending(conversationId:)` henüz gönderilmeyenleri `state` (`sending`, `queued`, `failed`) ve `error` değerleriyle listeler, `retry(clientId:)` ve `discard(clientId:)` tek bir mesaj içindir, `draft(conversationId:)` ve `setDraft(conversationId:text:)` gönderilmemiş metni 30 gün tutar. `conversationId` verilmezse ilk mesajın başlatacağı konuşma kastedilir. `YuvaEvent.outboxChanged(conversationId)` (Kotlin `YuvaEvent.OutboxChanged`) ne zaman yeniden okuyacağınızı bildirir. 50 mesajın ya da 100 MiB'ın üzerinde `send` `outbox_full` fırlatır. |
| `upload(contentsOf: url)` (Android `upload(uri)`) | Kullanıcının seçtiği bir dosyadan ek (`YuvaUpload`) oluşturur. Önce türüne ve boyutuna bakar; uygun değilse dosyayı yüklemeden sunucunun `413 attachment_too_large` ya da `415 attachment_type_not_allowed` hatasını fırlatır. |
| `sendFeedback(YuvaFeedback(...))` | Geri bildirim. |
| `rate(conversationId, rating, comment)` | `canRate` true olduğunda. |
| `setContactEmail(email)` | Yanıtlar için bir adres bırakır ve onay bağlantısını gönderir; kendi ekranlarınız içindir: `YuvaInbox.askEmailOffline` true ise sorun. `YuvaContact.emailConfirmation` (`email`, `state`, `expiresAt`) bağlantının durumunu, `YuvaEvent.contactUpdated(contact)` (Kotlin `YuvaEvent.ContactUpdated`) bu durumun değiştiğini bildirir. Hatalar: geçersiz adreste `400`, kanal adres istemiyorsa `403`, çok fazla denemede `429`. |
| `publicInbox()` | Oturum olmadan gelen kutusunun ayarları; yayımlanmış bir yardım merkezi varsa `help` doludur. |
| `help()`, `searchHelp(query:)`, `helpCollection(id:)`, `helpArticle(id:)` | Kendi ekranlarınız için yardım merkezini oturum olmadan okur. `locale` verilmezse cihazın dili kullanılır. Aramanın raporda sayılması için kullanıcı yazmayı bitirdiğinde `searchHelp`'e `final: true` verin. Yayımlanmış merkez yoksa `help_off` fırlatırlar. |
| `rateHelpArticle(id:rating:)`, `helpSearchClicked(query:articleId:)` | Evet ya da Hayır yanıtını (değişiyorsa önceki yanıt `previous` ile) ve kullanıcının açtığı sonucu gönderir. Makalenin kendi `locale` değerini verin. |
| `YuvaMessage.cards` | Mesajla gönderilen makaleler: `title`, `excerpt`, `url` ve `articleId`. |
| `events()` | Canlı güncellemeler (`AsyncStream` / `SharedFlow`). |
| `unread` | [Okunmamış sayıları](#okunmamış-rozeti). |
| `whatsNew(locale:, cursor:)`, `whatsNewEntry(id:)`, `markWhatsNewSeen(publishedAt)` | Yenilikler'i kendi ekranlarınız için oturumsuz okur ve okundu işaretler. |
| `roadmap()`, `ideas(stage:, query:, sort:, cursor:)`, `idea(id:)` | Herkese açık yol haritası panosunu okur. |
| `suggestIdea(title:, body:)`, `replyToIdea(id:, body:)`, `voteIdea(idea, voted:)` | Panoya yazar. Kimliği doğrulanmış kullanıcı gerekir (`canJoinRoadmap`), yoksa `403 sign_in_required`. |
| `subscriptions()`, `subscribe(listId, consentText)`, `unsubscribe(listId)` | Oturum açmış kullanıcının bülten abonelikleri. |

SDK olmadan kendi backend'inizden geri bildirim: `feedback:write` yetkisi olan bir API anahtarıyla
`POST /v1/feedback`.
