# Headless

Panelin ve widget'ın yaptığı her şey kendi kodunuza da açıktır: `/v1` üzerinde kendi gelen kutunuz,
kişi API'si üzerinde kendi sohbetiniz ya da taslaklarla yanıt veren bir bot. Çalışan kod
[`examples/`](../../examples) dizininde, MIT lisanslı.

## API anahtarları

Kodunuz `/v1` ile bir API anahtarıyla konuşur. Sahipler ve yöneticiler anahtarları Ayarlar → API
anahtarları altında ya da sunucuda oluşturur:

```sh
yuva api-key create --workspace <id|name> --name "Support bot" --scope conversations:read --scope messages:write
```

Bir anahtara yalnızca gereken [yetkileri](#yetkiler) verin (`--scope` yoksa hepsi verilir);
`--inbox <id>` onu bazı gelen kutularıyla sınırlar. Her anahtar, adı yazdığı her şeyde görünen bir
bottur. Anahtarları sunucularınızda tutun.

## Kendi gelen kutusu arayüzünüz

Konuşmaları tipli istemciyle okuyup yazın (`npm install useyuva`):

```ts
import { createYuvaApi } from "useyuva/api";

const api = createYuvaApi({ server: "https://support.example.com", apiKey: process.env.YUVA_API_KEY! });
const { data } = await api.GET("/v1/conversations", { params: { query: { status: ["open"] } } });
```

Go ile: `github.com/productdevbook/yuva/sdk/go/client` ([README](../../sdk/go/README.md)). Diğer
diller: [OpenAPI sözleşmesi](../../openapi/openapi.yaml). Ekibiniz için bir arayüz,
[OAuth](mcp.md#oauth) ile her üyenin yerine hareket edebilir.

Değişiklikleri izlemenin iki yolu var:

- **Olay akışını yoklayın.** `GET /v1/events/latest` ile başlayın, sonra
  `GET /v1/events?after=<position>&limit=100` çağırın, `events`'i işleyin, `next`'i saklayın ve
  `has_more` true olduğu sürece hemen tekrarlayın. Bkz. [`examples/inbox-feed`](../../examples/inbox-feed).
- **Bir WebSocket açık tutun:** `Authorization: Bearer <key>` ile `GET /v1/realtime`. Kaçırdıklarınızı
  almak için `?last_event_id=<last id handled>` ile yeniden bağlanın.

## Kendi sohbet arayüzünüz

Kişiler, API anahtarıyla değil kendi oturumlarıyla kişi API'sini (`/client/v1`) kullanır.
`createYuvaClient()` bunu DOM olmadan sarar; tarayıcılar, Node 22+, Bun, Deno ve worker'lar için:

```ts
import { createYuvaClient } from "useyuva";

const yuva = createYuvaClient({
  server: "https://support.example.com",
  channel: "yuva_pk_…",
  identityToken: () => fetch("/my/yuva-token").then((r) => r.text()),
});

yuva.on("event", (event) => console.log(event.type));
await yuva.connect();
const { conversation } = await yuva.startConversation({ body: "Hello" });
```

Rozet için, kişinin oturumuyla `GET /client/v1/unread` isteği `{"conversations": 2}` döndürür: bu gelen
kutusunda, geri bildirimler dahil, okunmamış yanıtı olan konuşmalarının sayısı. Bir konuşmadaki birden çok yanıt
bir kez sayılır. Bir konuşmayı okundu olarak işaretledikten sonra, akış `message.created`, `conversation.created`
veya `conversation.removed` gönderdiğinde ve yeniden bağlandıktan sonra sayıyı tekrar isteyin. Akıştaki `read`
çerçevesi ekibinizin neyi okuduğunu bildirir ve sayıyı değiştirmez.

Bir üyenin sildiği konuşma `/client/v1` içinde görünmez olur ve gerçek zamanlı akış bir `conversation.removed`
çerçevesi (`data: { id }`) gönderir: konuşmayı listenizden çıkarın, açıksa kapatın. Bu kimliğe gönderilen
mesaj yeni bir konuşma başlatır; yanıttaki `conversation_id` onu belirtir. Konuşma geri alınırsa yeniden
`conversation.created` olarak gelir. `createYuvaClient()` onu
`conversationRemoved` olayı (`{ id }`) olarak yayar, React kancaları konuşmayı listeden çıkarır; Swift ve Kotlin
SDK'ları `YuvaEvent.conversationRemoved(id:)` / `YuvaEvent.ConversationRemoved(id)` gönderir.

Bir üye [bir mesajı kaldırdığında](#bir-mesajı-kaldırma) akış bir `message.redacted` çerçevesi gönderir; `data`,
`redacted: true`, boş bir `body` ve eksiz mesajdır: mesajı yerinde değiştirin ve "Bu mesaj kaldırıldı" gösterin.
Aynı mesaj sonraki bir tekrar oynatmada veya listede de `redacted: true` taşır.
`createYuvaClient()` çerçeveyi `event` olayında iletir, React kancaları mesajı günceller; Swift ve Kotlin SDK'ları
`YuvaEvent.messageRedacted(_:)` / `YuvaEvent.MessageRedacted(message)` gönderir.

### Yapay zekâ temsilcisi

Kanalda [yapay zekâ temsilcisi](ai-agent.md) kendisi yanıtlıyorsa kişi API'si bunu söyler: gelen kutusunda `ai` (`name`,
`now`, `ask_consent`, `privacy_url`), konuşmada `ai_handling`, mesajlarının yazarında `ai: true`. Konuşma oluştururken
ya da mesaj gönderirken `ai_consent: true` müşterinin onayını kaydeder, `ask_person: true` devreder; isteği metin olarak
da gönderin. "Yapay zekâ" etiketini gösterin ve `ai_handling` doğruyken "Bir kişiyle görüş" sunun.

### Canlı bağlantı sınırları

`GET /client/v1/realtime`, bir ziyaretçinin ya da bir adresin açık tutabileceklerini sınırlar:

| Sınır | Değer |
|---|---|
| Açık bağlantı | Her sunucuda oturum başına 20, adres başına 200 |
| Yeni bağlantı | Oturum başına dakikada 30, adres başına dakikada 120; fazlası `Retry-After` ile `429 rate_limited` döndürür, tarayıcı bunu kapanmış bir soket (1006) olarak bildirir |

Açık bağlantı sınırını aşan bir bağlantı kabul edilir ve hemen `1013` koduyla, `too_many_connections;retry_after=30`
gerekçesiyle kapatılır; açık olanlar kalır. En az o kadar saniye bekleyin, tekrarladıkça beklemeyi artırın ve
yalnızca sayfa ya da uygulama yeniden kullanıma girdiğinde bağlanın.

Bir bağlantı en çok 1.000 olayı tekrar oynatır ve oturumu oluşturulmadan önceki hiçbir şeyi oynatmaz.
`last_event_id` ile şimdi arasında daha fazlası varsa `resync_required` gönderir: süresi dolmuş bir konum gibi
HTTP üzerinden yeniden yükleyin.

### Ziyaretçinin dili

`/client/v1` isteklerinde ziyaretçinin dilini `Accept-Language` ile gönderin. `inbox.chat.greeting` ve
`inbox.branding.greeting` o zaman karşılamayı o dilde taşır (`de-AT` için `de` metni de kullanılır), yoksa varsayılan
karşılamayı. Tarayıcı bir WebSocket'e başlık ekleyemez; bu yüzden aynı etiketi `GET /client/v1/realtime` isteğine
`?locale=` olarak verin: `inbox.updated` olayları onu kullanır. Dil etiketi olmayan bir değer `400` yanıtını alır.
`createYuvaClient({ locale })` ikisini de yapar. `setLocale(locale)` dili sonradan değiştirir ve yeniden bağlanır;
ayarları yeni dilde almak için `refresh()` ya da `channelSettings()` çağırın. Widget kendi `locale` değerini gönderir.

Metinleri `greeting` alanının yanındaki `greeting_translations` ile ayarlayın; sohbet kanalında `chat`, gelen
kutusunda `branding` içinde: dil etiketinden metne bir nesne, her biri en çok 500 karakterlik en çok 50 metin.
Kanalın karşılaması gelen kutusununkinin önüne geçer. Alanı içermeyen bir güncelleme metinleri korur, `{}` siler;
metin varken `greeting` boş olamaz.

### Ziyaretçinin adı ve e-posta adresi

Bir sohbet kanalı bunları istiyorsa oturum ve kanal yanıtlarındaki `inbox.chat.pre_chat` bunu söyler: `name` ve
`email` ayrı ayrı `off`, `optional` ya da `required`, `timing` ise `before_first_message` ya da
`after_first_message` olur. İkisi de `off` ise alan gelmez. Bilgileri istemciniz sorar ve `required` kuralını o
uygular; sunucu bunlar olmadan gelen mesajı asla reddetmez. Birini ya da ikisini `PUT /client/v1/contact` ile
gönderin:

```bash
curl -X PUT https://support.example.com/client/v1/contact \
  -H "Authorization: Bearer $SESSION_TOKEN" -H "Origin: https://www.example.com" \
  -H "Content-Type: application/json" \
  -d '{"name": "Ada Lovelace", "email": "ada@example.com"}'
```

`createYuvaClient()` ile bu `yuva.updateContact({ name, email })` çağrısıdır.

- Yanıt kişidir. Ad yalnızca kişinin adı yokken ya da hâlâ ziyaretçinin daha önce yazdığı adken kullanılır:
  ekibinizin verdiği ad kalır ve yanıtta o görünür.
- `403 forbidden`: kanal o alanı istemiyordur ya da oturum açmış bir kişi ad göndermiştir (onu
  [kimlik token'ı](identity.md) adlandırır). Hiçbir şey kaydedilmez; formu kaldırıp devam edin.
- `email`, `ask_email_offline` açıkken de kabul edilir ve yazılan her adres gibi işlenir:

Bir ziyaretçinin yazdığı adres (`PUT /client/v1/contact` ya da `PUT /client/v1/contact/email`, geri bildirim formu ya da bir
[kimlik token'ındaki](identity.md) onaylanmamış `email`) ayrı tutulur. Ona yalnızca tek bir onay bağlantısı
gönderilir ve yanıtlar ancak onaylandıktan sonra e-postayla gider. Kişideki `email_confirmation` durumu söyler:

| `state` | Anlamı |
|---|---|
| `sent` | Bir bağlantı gitti ve henüz onaylanmadı ya da geri dönmedi; `expires_at` süresinin dolduğu andır (24 saat). |
| `undeliverable` | Bağlantı ya da önceki bir e-posta geri döndü: başka bir adres isteyin. |
| `confirmed` | Adres artık kişinin `email` alanıdır. |
| `limited` | Adres, ziyaretçinin ağı, kişi ya da çalışma alanı onay e-postaları sınırına şimdilik ulaştığı için hiçbir bağlantı gitmedi. Bunu söyleyin ve ziyaretçiden daha sonra denemesini ya da başka bir adres kullanmasını isteyin; bağlantı gönderildiğini söylemeyin. |

Hiçbir şey başlatılmadığında `email_confirmation` gelmez: kişi son bir saatte zaten üç adres yazmıştır ya da
adres çalışma alanındaki başka bir kişiye aittir. Ziyaretçiye göstereceğiniz şeyde bunu `limited` gibi ele
alın.

Canlı bağlantıdaki bir `contact.updated` çerçevesi her değişikliği taşır. Sınırlar: aynı ağdan adres başına
günde 3, sunucuda adres başına günde 10, kişi başına günde 6, ağ ve çalışma alanı başına günde 30 ve çalışma
alanı başına günde 2.000.

### Uygulama ve cihaz bilgileri

Widget ve SDK'lar, bir hata bildirimi için desteğin ihtiyaç duyduğu bilgileri müşteri yazmadan
`POST /client/v1/session` üzerindeki `client_info` ile gönderir. `POST /client/v1/conversations` ya da
`POST /client/v1/conversations/{id}/messages` üzerindeki bir `client_info` (multipart'ta JSON nesnesini
taşıyan bir `client_info` parçası) o istekten itibaren oturumunkinin yerini alır. Her alan isteğe bağlıdır:

| Alan | Sınır | Örnek |
|---|---|---|
| `app_version`, `build` | 50 karakter | `2.3.1`, `231` |
| `sdk_name`, `sdk_version` | 50 karakter | `yuva-js`, `yuva-swift`, `yuva-kotlin`; `0.5.0` |
| `platform` | `ios`, `android` ya da `web` | `android` |
| `os`, `os_version` | 50 karakter | `Android`, `15` |
| `device_manufacturer`, `device_model` | 100 karakter | `samsung`, `SM-S911B` |
| `app_locale`, `device_locale` | 35 karakter | `tr`, `tr-TR` |
| `timezone` | 64 karakter, bir IANA saat dilimi | `Europe/Istanbul` |
| `screen` | 50 karakter, piksel olarak genişlik x yükseklik | `1080x2340` |
| `free_storage_mb` | 0 ya da daha büyük bir tam sayı | `5120` |

Değerlerin baştaki ve sondaki boşlukları atılır, boş değerler yok sayılır ve bilinmeyen anahtarlar düşülür.
Daha uzun bir değer, başka bir `platform` ya da bir NUL karakteri `400` döndürür ve hiçbir şey kaydedilmez.
Adlar geri bildirim formunun `app_version`, `build`, `os`, `os_version` ve `device_model` alanlarıyla aynıdır.

Üyeler en son değeri konuşmada (`GET /v1/conversations/{id}`) ve kişide (`GET /v1/contacts/{id}`, kişinin
tüm konuşmaları içindeki en sonuncusu) salt okunur `client_info` ve `client_info_at` olarak, ayrıca bunları
taşıyan olaylarda ve webhook'larda okur; MCP'nin `get_conversation` ve `get_contact` araçları onu
`customer_content` içinde döndürür. `/client/v1` onu hiçbir zaman döndürmez. Sunucu aldığını saklar: hiçbir
şey göndermemek için `createYuvaClient()`'a `clientInfo: false` verin, widget'ta `client-info="off"`
kullanın ya da Swift ve Kotlin yapılandırmasında `sendsClientInfo: false` ayarlayın.

### Ziyaretçinin bulunduğu sayfa

`POST /client/v1/conversations` ve `POST /client/v1/conversations/{id}/messages` (JSON ya da multipart)
`page_url` ve `page_title` alır:

```json
{"body": "KDV dahil mi?", "page_url": "https://www.example.com/pricing?plan=pro", "page_title": "Fiyatlar"}
```

Sunucu adresi sorgu ve parça (fragment) olmadan, yalnızca o origin'e izin veren bir `chat` kanalında saklar. Geri
kalan her şey, 300 karakterden uzun bir başlık da, atılır: sayfa bir mesajı asla reddettirmez. Üyeler, ziyaretçinin
sayfa taşıyan en son mesajının sayfasını konuşmada `latest_page` (`url`, `title`, `seen_at`) olarak okur; konuşmanın
başladığı sayfa yanındaki `page` alanındadır. Yalnızca son sayfa saklanır, geçmiş tutulmaz ve konuşmayla birlikte
silinir; birleştirme daha yeni olanı tutar. `conversation.updated` adres değiştiğinde gönderilir, aynı sayfadan gelen
başka bir mesajda gönderilmez. `/client/v1` onu hiçbir zaman döndürmez. Widget ve `createYuvaClient()` tarayıcıda sayfayı
her mesajla gönderir. `clientInfo: false` ya da `client-info="off"` onu sonraki mesajlardan çıkarır, konuşmanın
başlangıcından çıkarmaz; `startConversation()` ya da `sendMessage()` içindeki `page_url: null` yalnızca o mesajda
göndermez, kendi `page_url` değeriniz ise onun yerine geçer.

### Ekip ne zaman dönüyor

Gelen kutusu ayarları (`GET /client/v1/channels/{key}`, oturum ve `inbox.updated` çerçevesi) `open_now` alanını ve o
`false` iken `opens_at` alanını taşır: haftalık çalışma saatlerinin bir sonraki başlangıcı, UTC olarak. Kapalı günler ve gelen
kutusunun saat dilimindeki saat değişiklikleri hesaba katılmıştır; ziyaretçinin kendi saat dilimi ve dilinde gösterin:

```json
{"open_now": false, "opens_at": "2027-04-26T06:00:00Z"}
```

Gelen kutusu açıkken, haftalık saatler kapalıyken (kapalı bir günde de) ya da hiç aralık içermiyorken, iki yıl içinde bir
açılış yokken ve eski sunucularda `opens_at` bulunmaz: o zaman yalnızca şu anda kimsenin olmadığını söyleyin. Çalışma
saatleri başladığında ya da bittiğinde hiçbir şey gönderilmez; ayarları `opens_at` anında yeniden okuyun.

### Dökümler ve bölünen konuşmalar

`inbox.chat.transcript` `true` iken ziyaretçi bir konuşmanın kopyasını [e-postayla alabilir](widget.md#konuşma-dökümleri):

```ts
const { state } = await yuva.sendTranscript(conversationId, "ada@example.com");
```

Adres verilmezse döküm kişinin doğrulanmış adresine gider. `sent`: döküm yola çıktı. `confirm_email`: ziyaretçi onay
bağlantısını açınca gönderilir; [bağlantının gidip gitmediğini](#ziyaretçinin-adı-ve-e-posta-adresi) görmek için `refresh()`
çağırıp kişinin `email_confirmation` alanını okuyun. Hatalar `ApiError` olarak gelir: `409 no_contact_address` (adres
isteyin), `409 suppressed` (doğrulanmış adrese giden posta geri döndü ya da spam olarak bildirildi), `409 transcript_empty`,
`409 no_email_channel`, `403 forbidden` (dökümler kapalı) ya da `429 rate_limited` (bir konuşma için günde 3, bir kişi için
günde 5).

Bir üye konuşmayı böldüğünde mesajların bir kısmı yeni bir konuşmaya taşınır. Yeni konuşma `conversation.created` olarak
gelir; asıl konuşmanın `conversation.updated` çerçevesi yeni bir `split_at` taşır. Bu değer bildiğiniz `split_at` değerinden
farklıysa konuşmayı ve mesajlarını yeniden yükleyin: taşınan mesajlar artık onda değildir. `useConversations()`,
`useMessages()` ve widget bunu kendisi yapar.

### Proaktif bir mesajı yanıtlama

Gelen kutusu ayarlarındaki `chat.proactive_messages` (`GET /client/v1/channels/{key}`, oturum ve `inbox.updated`
çerçevesi), şu anda sunulacak [proaktif mesajları](widget.md#proaktif-mesajlar) ekibin belirlediği sırayla listeler:

```json
[{"id": "018f…", "revision": 2, "url_patterns": ["/pricing"], "delay_seconds": 20, "text": "Planlarla ilgili sorunuz mu var?"}]
```

Yalnızca etkin olanlar, isteğin dilindeki metinle listelenir; yalnızca çalışma saatlerinde sunulanlar gelen kutusu
açıkken yer alır. Hiç mesaj yoksa ve `app` kanallarında alan bulunmaz. Ne zaman gösterileceğine sayfanız karar verir:
desenleri sayfanın yoluyla karşılaştırın ve ziyaretçinin neyi kapattığını hatırlamak için `id` ile `revision` kullanın.
Çalışma saatlerinin başlaması ve bitmesi `inbox.updated` göndermez.

Ziyaretçi yanıtladığında id'yi yeni konuşmayla birlikte gönderin (JSON ya da multipart):

```json
{"body": "Okullar için indirim var mı?", "proactive_message_id": "018f…"}
```

İstemciyle:

```ts
await yuva.startConversation({ body: "Okullar için indirim var mı?", proactive_message_id: "018f…" });
```

Konuşma, ziyaretçinin yanıtladığı metni taşıyan bir `system` mesajıyla (`direction: "out"`) başlar, ardından
ziyaretçinin kendi mesajı gelir; ikisi için de `message.created` gönderilir. Bu metin e-postayla gönderilmez ve yanıt
sayılmaz. Üyeler, proaktif mesaj silinene kadar konuşmada `proactive_message_id` alanını okur; metin kalır. Oturumun
kanalındaki etkin bir mesajı göstermeyen bir id atılır ve konuşma onsuz başlar.

Tarayıcı dışında bir `app` kanalının anahtarını kullanın; `chat` kanalları yalnızca izin verilen
origin'leri kabul eder. React hook'ları `useyuva/react` içinde; tüm seçenekler
[SDK README](../../sdk/js/README.md)'sinde.

## Müşterinin mesajını göndermek

Bir anahtar, müşterinin yazdığını `POST /v1/conversations/{id}/messages` ile `direction: "in"` olarak gönderir.
Kapalı, beklemede ya da ertelenmiş bir konuşmaya ne olacağını `reopen` belirler:

| `reopen` | Etkisi |
| --- | --- |
| `true` | Konuşma, sohbetten ya da e-postayla gelen bir mesajdaki gibi yeniden açılır: kurallar, atama ve SLA hedefleri işler. |
| `false` | Mesaj geçmiş olarak saklanır. Durum değişmez ve yapay zekâ temsilcisi onu asla yanıtlamaz. |
| gönderilmezse | Durum değişmez. Yalnızca yapay zekâ temsilcisinin kendi başına yanıtladığı bir kanalda (mod `automatic`) konuşma yeniden açılır. |

Eski mesajları Yuva'ya kopyalarken `false` gönderin.

## Taslakla yanıtlayan bot

[Yapay zekâ temsilcisi](ai-agent.md) başka bir şeydir: Yuva'nın parçasıdır, Claude ya da OpenAI anahtarınızla
bilginizden yanıtlar ve [Botlar gönderebilir](#botlar-gönderebilir) ne derse desin kanal kanal açılır. Aşağıdaki kendi
botunuz sizin kodunuzdur; yalnızca taslak mı yazacağına [Botlar gönderebilir](#botlar-gönderebilir) karar verir.

1. Botunuzu gösteren, `message.created` için bir [webhook](webhooks.md) ekleyin.
2. [İmzayı doğrulayın](webhooks.md#webhook-imzasını-doğrulayın) ve yalnızca `direction: "in"` ve
   `kind: "message"` olan `data.message` üzerinde işlem yapın.
3. Yanıtı taslak olarak gönderin. Gelen mesajdan türetilen bir `Idempotency-Key`, yeniden denenen bir
   webhook'un ikinci bir taslak oluşturmasını engeller:

```sh
curl -X POST https://support.example.com/v1/conversations/$CONVERSATION/messages \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: draft-bot:$INCOMING_MESSAGE_ID" \
  -d '{"kind": "message", "direction": "out", "draft": true, "body": "Thanks, we are on it."}'
```

Bir üye taslağı botun adıyla görür ve gönderir, düzenler ya da atar. Bkz.
[`examples/draft-bot`](../../examples/draft-bot).

### Botlar gönderebilir

**Botlar gönderebilir** çalışma alanı ayarı (Ayarlar → API anahtarları) varsayılan olarak kapalıdır:
bu durumda bir anahtarın giden mesajı taslak olmak zorundadır (yoksa `403 bot_sending_disabled`).
Açıkken `messages:write` yetkili bir anahtar doğrudan yanıt verir, `drafts:send` ile taslakları da
gönderir. Bunu yalnızca panelde oturum açmış bir sahip ya da yönetici değiştirebilir
(`PATCH /v1/workspace` üzerinde `bots_may_send`), anahtarlar asla.

Ayar yalnızca anahtarlar için değil, her asistan için geçerlidir: bağlı bir uygulamanın ([OAuth](mcp.md#oauth)
istemcisi) token'ı, hangi kaynak için verilmiş olursa olsun, ayar açık değilse taslak olarak iletir. Yalnızca
[üye uygulamaları](#üye-uygulamaları) ayar ne derse desin üye olarak gönderir.

[Otomasyon kuralları](automation.md) müşterilere hazır yanıtla cevap verir. Bir hazır yanıtın `saved_by` alanı
metnini en son kimin değiştirdiğini söyler. **Botlar gönderebilir** kapalıyken bir kural onu yalnızca bir sahip ya da
yönetici kaydettiyse gönderir.

## Ekipler

Ekip, gelen kutularına erişim verilen, adı olan bir üye grubudur. Bir üye bir gelen kutusuna kendi
yetkisiyle, ait olduğu herhangi bir ekiple ya da ikisiyle ulaşır: erişim bunların birleşimidir; yani
başka bir yetki gelen kutusunu vermeye devam ederken bir yetkiyi kaldırmak hiçbir şeyi değiştirmez.
Bir konuşma bir üyeye olduğu gibi bir ekibe de atanabilir.

```sh
curl -X POST https://support.example.com/v1/teams \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"name": "Billing", "description": "Invoices and refunds"}'
curl -X PUT https://support.example.com/v1/teams/$TEAM/inboxes/$INBOX -H "Authorization: Bearer $YUVA_API_KEY"
curl -X PUT https://support.example.com/v1/teams/$TEAM/members/$MEMBER -H "Authorization: Bearer $YUVA_API_KEY"
```

| Çağrı | Ne yapar |
|---|---|
| `GET /v1/teams` | Ekipleri ada göre listeler: `{"items": [...]}`. |
| `POST /v1/teams` | Ekip oluşturur (`name` 1 ila 64 karakter ve benzersiz: `409 team_taken`; isteğe bağlı `description`, en fazla 500). `201`. |
| `GET`, `PATCH`, `DELETE /v1/teams/{teamId}` | Ekibi okur, adını veya açıklamasını değiştirir (`PATCH` en az bir alan ister) ya da siler. |
| `PUT`, `DELETE /v1/teams/{teamId}/members/{memberId}` | Üye ekler veya çıkarır. `204`; tekrarı hiçbir şeyi değiştirmez. |
| `PUT`, `DELETE /v1/teams/{teamId}/inboxes/{inboxId}` | Gelen kutusu yetkisi verir veya kaldırır. `204`; tekrarı hiçbir şeyi değiştirmez. |
| `GET /v1/inboxes/{inboxId}/members` | Bir gelen kutusuna kimlerin erişimi var. Her üyede `via` (`direct`, ya da erişimi yalnızca ekipler veriyorsa `team`) ve gelen kutusunu veren ekipler olan `team_ids` bulunur. |

Bir ekip ve bir gelen kutusu konuşmaları kendiliğinden de dağıtabilir: bkz. [Otomatik atama](assignment.md).

Bir ekipte `id`, `name`, `description`, `member_ids`, `inbox_ids` (ikisi de eklenme sırasıyla),
`created_at` ve `updated_at` bulunur. Ekip başına en fazla 500 üye ve 100 gelen kutusu (`403 team_limit`);
bilinmeyen bir ekip, üye veya gelen kutusu `404` verir.

Okumak için `inboxes:read`, yazmak için `inboxes:manage` ve bir sahip, yönetici ya da gelen kutularıyla
sınırlı olmayan bir anahtar gerekir (temsilciler `403 forbidden` alır). Sahipler, yöneticiler ve
sınırsız anahtarlar her ekibi görür; temsilci üyesi olduğu ekipleri ve gördüğü bir gelen kutusuna yetkili
ekipleri görür; gelen kutularıyla sınırlı bir anahtar, o gelen kutularından birine yetkili ekipleri görür.
Göremediğiniz ekip `404` verir ve aldığınız `inbox_ids` yalnızca görebildiğiniz gelen kutularını listeler.

Bir üyenin doğrudan yetkisini kaldırmak (`DELETE /v1/inboxes/{inboxId}/members/{memberId}`) bir ekibin ona
verdiğini kaldırmaz; bunun yerine üyeyi ekipten çıkarın ya da ekibin gelen kutusu yetkisini kaldırın.

### Bir ekibe atama

`PATCH /v1/conversations/{conversationId}`, `assignee_id` yanında `team_id` alır (bir ekip kimliği ya da
temizlemek için `null`). Ekibin konuşmanın gelen kutusuna yetkisi olmalıdır; yoksa çağrı
`422 team_access` verir; çağrı sürerken silinen ya da yetkisi alınan ekip de aynısını verir.
`POST /v1/conversations/{conversationId}/move` ile taşınan bir konuşma, ekibini yalnızca ekibin hedef
gelen kutusuna yetkisi varsa korur. Bir ekibi silmek ya da gelen kutusu yetkisini kaldırmak, ilgili
konuşmalarda `team_id` değerini temizler; her biri için bir `conversation.updated` gönderilir.
Konuşmada ekip varsa `team_id` bulunur; bu ayrı bir alandır ve `assignee=unassigned` ekip ne olursa olsun
hâlâ "üye yok" demektir. `POST /v1/conversations/bulk` da `team_id` ve `priority` alır: ekibin gelen
kutusuna yetkisi olmayan bir konuşma, `team_access` koduyla `failed` içinde listelenir.
`POST /v1/conversations` ekip almaz.

| Liste filtresi | Gösterir |
|---|---|
| `GET /v1/conversations?team_id=<id>` | Bu ekibe atanmış konuşmalar. |
| `GET /v1/conversations?team=mine` | İstek yapan üyenin bir ekibine atanmış konuşmalar. Yalnızca üye oturumları; anahtar `400` alır. |

`GET /v1/conversations/counts` içinde `teams` (spam olmayan açık konuşmalar, ekip kimliği başına) ve
`mine_teams` (isteği yapanın herhangi bir ekibine atanmış açık konuşmalar; anahtarlar için `0`) bulunur.

### Ekip tanıtıcıları

Bir ekibin `handle` değeri olabilir: 2–32 karakter, küçük harf, rakam, `_` ve `-` (harf ya da rakamla başlar), örneğin
`billing`. Yazma alanı `@billing` ifadesini, ekibin konuşmanın gelen kutusunu görebilen üyelerinin anmalarına çevirir;
sunucu `@`'in kendisini okumaz. `POST /v1/teams` veya `PATCH /v1/teams/{teamId}` ile `handle` olarak ayarlayın (`null`
kaldırır). Büyük harf küçüğe çevrilir, başka bir ekibin tanıtıcısı (büyük/küçük harf farkı olmadan) `409 handle_taken`
döner, desen dışındaki her şey `400`. Ekipler `handle` taşır ve MCP aracı `list_teams` onu gösterir.

### Olaylar

- `team.created`, `team.updated` ve `team.deleted`, [olay akışına ve gerçek zamanlı bağlantıya](#olay-akışı-ve-gerçek-zamanlı-bağlantı)
  ve [webhook'lara](webhooks.md#olaylar) gider. `team.updated`; ad, açıklama ve her üye ya da gelen kutusu
  değişikliğinden sonra gelir; ekipten çıkarılan üyeler `removed_member_ids` içindedir. `inboxes:read`
  gerekir ve her gelen kutusunu gören kullanıcılara, ekibin üyelerine ve gelen kutularından birini gören
  kullanıcılara ulaşır.
- `inbox_access.changed`, erişimi değişen her üye ve gelen kutusu için bir kez gönderilir; neden doğrudan
  bir yetki, bir ekip ya da ekibin kaldırılması olabilir. Erişimi aynı bırakan bir değişiklik olay göndermez.
- Bir ekibe atama, yükünde `team_id` taşıyan `conversation.updated` içinde görünür.
- [Denetim günlüğü](operations.md#denetim-günlüğü) `team.created`, `team.deleted`, `team.member_added`,
  `team.member_removed`, `team.inbox_access_granted` ve `team.inbox_access_revoked` kayıtlarını tutar.

[MCP](mcp.md) asistanları `list_teams`, `team_id` veya `remove_team` ile `assign` ve `team_id` ile
`search_conversations` kullanır.

## Otomasyon kuralları

Tetikleyiciler, koşullar, eylemler ve her çalıştırmanın günlüğü: [Otomasyon kuralları](automation.md). Bunları
`/v1/automation-rules` ile yönetin (okumak için `automations:read`, yazmak için `automations:manage`).

## SLA politikaları

Mesai saatlerine göre yanıt süresi hedefleri, uyarılar ve ihlaller: [SLA politikaları](sla.md). Bunları
`GET`, `POST /v1/sla-policies`, `GET`, `PATCH`, `DELETE /v1/sla-policies/{slaPolicyId}` ve
`PUT /v1/sla-policies/order` ile yönetin (okumak için `inboxes:read`, yazmak için `inboxes:manage`; sahipler,
yöneticiler ve gelen kutularıyla sınırlı olmayan anahtarlar). Konuşmalar `sla` taşır, liste `sort=sla_due` ve
`sla_state` alır, `conversation.sla_warning` ile `conversation.sla_breached` olay akışına ve webhook'lara ulaşır.

## Sayılar, hedefi aşan listeler ve toplu taşıma

`GET /v1/conversations` içindeki her konuşma `message_count` taşır: mesajları; düzeltilmiş (redacted) olanlar sayılır,
notlar, zaman çizelgesi olayları, iletmeler ve taslaklar sayılmaz. Bir [SLA](sla.md#8-durumu-okuyun) hedefini kaçıran konuşmaları
listelemek için `sla_breached_after` ve `sla_breached_before` (tarih-saat) ile tek bir politika için `sla_policy_id`
verin. Üçünden herhangi biri bir ihlal ister ve verdiğiniz her şey aynı ihlal için geçerli olmalıdır: o aralıkta, o
politika altında ihlal edilmiş bir hedef. `before`'dan önce olmayan bir `after` `400 validation_failed` döner, var
olmayan bir politika hiçbir şeyle eşleşmez. [Kayıtlı görünümler](#kayıtlı-görünümler) de bu filtreleri alır.

`POST /v1/conversations/bulk` en çok 100 konuşmayı başka bir gelen kutusuna da taşır: tek bir konuşmanın taşınması
gibi, `inbox_id`'yi tek başına gönderin. Göremediğiniz bir gelen kutusu tüm istek için `400` döner. Taşınamayan bir
konuşma, taşımanın koduyla `failed` içinde listelenir: `not_found`, `no_email_channel` (e-posta kanalı olmayan bir
gelen kutusuna e-posta konuşması), `purpose_mismatch` (bir posta gelen kutusuna sohbet, uygulama veya API
konuşması), `forbidden` (başka bir üyenin kişisel posta kutusundan çıkarma) ya da `validation_failed` (zaten orada);
diğerleri taşınır. [Devir](team-mail.md#yetki-devri) ile yalnızca okuyabildiğiniz bir kişisel posta kutusuna taşımak tüm
istek için `403` döner.

## Konuşmaları birleştirme

Bir müşteri aynı konuda iki kez yazdıysa kopyaları tek konuşmada birleştirin. `POST
/v1/conversations/{conversationId}/merge`, `source_ids` (1–10 konuşma) alır; bunların her şeyini yoldaki
konuşmaya, yani hedefe taşır ve sonra siler. Mesajlar, notlar, ekler, etiketler, katılımcılar, SLA sonuçları,
olay, fikir ve sorun bağlantıları ile bildirimler taşınır; her kaynağın okuma konumları, yıldızları ve sabitlemeleri
taşınmaz. Hedef, herhangi bir kaynak açıksa açılır, atananı yoksa atananı olan en son kaynağın atananını alır ve
SLA'sı tüm mesajlardan yeniden hesaplanır. Zaman çizelgesi, birleştirilen konuşma sayısını içeren bir `merged` olayı
gösterir; konularını asla.

Her konuşma görebildiğiniz biri (aksi hâlde `404`, başka çalışma alanınınkiler dahil), aynı gelen kutusunda
(`409 inbox_mismatch`: önce taşıyın), aynı kişinin (`409 contact_mismatch`) ve aynı kanalın
(`409 channel_mismatch`) olmalı; hiçbiri çöpte, spam ya da bir üyenin gönderilmemiş yeni postası olmamalıdır
(`409 not_mergeable`). Kaynaklar arasındaki hedef `400 validation_failed` döner. Ajanlar yazabildikleri gelen
kutularında birleştirir; kişisel bir posta kutusunda yalnızca sahibi birleştirir (`403 forbidden`). `conversations:write`
ister ve tamamlanmış bir birleştirmeyi tekrarlamak `200` döner, hiçbir şeyi değiştirmez.

Birleştirilen her konuşmanın kimliği çalışmaya devam eder. Hedefi görebiliyorsanız `GET /v1/conversations/{id}`
`merged_into_id` ile `404` döner; bir kişinin ona yaptığı çağrılar ve widget'taki bir ziyaretçi mesajı hedefe düşer;
mesajlarından birine gelen bir e-posta yanıtı hedefe bağlanır. Webhook'lar ve gerçek zamanlı akış her kaynak için
`merged_into_id` ile `conversation.deleted`, hedef için `conversation.updated` gönderir.
[Denetim günlüğü](operations.md#denetim-günlüğü) `conversation.merged` kaydeder.

## Kayıtlı görünümler

Kayıtlı görünüm, konuşma listesi filtrelerinin adlandırılmış bir kümesidir. Kişisel görünümler tek bir üyeye aittir;
çalışma alanı görünümleri herkesle, ekip görünümleri bir ekiple paylaşılır.

```sh
curl -X POST https://support.example.com/v1/views \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"visibility": "workspace", "name": "Open Pro refunds",
       "filters": {"status": "open,pending", "q": "refund -spam", "field.plan": "pro"}}'
```

| Çağrı | Ne yapar |
|---|---|
| `GET /v1/views` | Kişisel görünümleriniz, çalışma alanının görünümleri ve ekiplerinizin görünümleri; her biri `position` ve ada göre: `{"items": [...]}`. `?team_id=` ile yalnızca o ekibin görünümleri; ekibin üyeleri, sahipler, yöneticiler ve gelen kutularıyla sınırlı olmayan anahtarlar görür (diğerleri `404` alır). |
| `POST /v1/views` | Bir görünüm kaydeder: `visibility` (`personal`, `workspace` veya `team`), `name`, `filters`, ekip görünümü için `team_id`, isteğe bağlı `position`. `201`. |
| `GET`, `PATCH`, `DELETE /v1/views/{viewId}` | Görünümü okur, değiştirir veya siler. `PATCH` `name`, `filters` (tüm kümeyi değiştirir) ve `position` alır; görünürlük ve ekip değişmez. |
| `PUT /v1/views/order` | `{"ids": [...]}`, 1 ile 50 görünüm: her biri dizin sırasını konum olarak alır. Her görünümü görebiliyor (`404`) ve değiştirebiliyor (`403`) olmalısınız; aksi halde hiçbir şey taşınmaz. `204`. |

Bir görünümde `id`, `visibility`, `owner_member_id` (yalnızca kişisel), `team_id` (yalnızca ekip), `name`, `filters`,
`position`, `count`, `count_capped`, `count_unavailable`, `created_at` ve `updated_at` bulunur.

### Filtreler

Bir görünüm, konuşma filtreleri ya da `object: "contact"` ile [kişi filtreleri](contacts.md#4-kayıtlı-kişi-görünümleri) tutar.

`filters`, `GET /v1/conversations` sorgu parametrelerinin ve değerlerinin (metin olarak) bir nesnesidir; örneğin
`status`, `label_id`, `assignee`, `team`, `q` ve `field.<key>`. `cursor` ve `limit` filtre değildir. Filtre, listenin
denetlediği gibi ve kaydeden kişi için denetlenir: bilinmeyen bir ad, listenin reddettiği bir değer veya var olmayan
bir etiket ya da ekip, parametreyi `field` ile gösteren `400 validation_failed` döndürür. Bir görünümde en fazla 30
filtre bulunur, her biri en çok 2000 karakter. `assignee=me`, `team=mine` ve `pinned`, görünümü okuyan kişi için
çözülür.

### Sayaçlar

Her görünümde `count` bulunur: filtrelerine uyan açık konuşmalar, okuyanın kendi gelen kutusu erişimiyle sayılır;
paylaşılan bir görünüm okuyanın göremediğini asla saymaz. `open` içermeyen bir durum filtresi 0 sayar.

| Alan | Anlamı |
|---|---|
| `count` | En fazla 1000. Filtreler okuyana uygulanmıyorsa (göremediği bir gelen kutusu, bir API anahtarı için `assignee=me`) ve sayım başarısız olduysa yoktur. |
| `count_capped` | 1000'den fazlası eşleştiğinde `true`. |
| `count_unavailable` | Sayım bir saniyeden uzun sürdüğünde `true`. |

### Kim ne yapabilir

| Kim | Yapabilir |
|---|---|
| Oturum açmış her üye | Kendi kişisel görünümlerini yönetir; çalışma alanı ve kendi ekiplerinin görünümlerini okur. |
| Sahipler ve yöneticiler | Ayrıca çalışma alanı ve ekip görünümlerini yönetir. Temsilciler `403 forbidden` alır. |
| Bağlı uygulamalar (OAuth) | `views:write` ile kişisel görünümler; sahipler ve yöneticiler için `views:write` ile çalışma alanı ve ekip görünümleri. |
| API anahtarları | `views:write` ile çalışma alanı görünümleri, gelen kutularıyla sınırlı değilse ekip görünümleri. Kişisel görünümler: `403 member_session_required`. |

Ekip üyeleri ekiplerinin görünümlerini görür ama değiştiremez. Başka bir üyenin kişisel görünümü `404` döndürür.
Yalnızca `views:write` taşıyan bir anahtar her görünüm uç noktasında `403 insufficient_scope` alır:
`conversations:read` ekleyin.

Bir üyenin en fazla 50 kişisel görünümü, çalışma alanının 50 çalışma alanı görünümü ve her ekibin 50 ekip görünümü
olabilir (`403 view_limit`).

### Bir şey silindiğinde

Bir etiketi, ekibi veya özel alanı silmek, onu kullanan her görünümden `label_id`, `team_id` veya `field.<key>`
filtresini kaldırır; görünümün geri kalanı kalır. Yeniden adlandırma hiçbir şeyi değiştirmez. Bir ekibi silmek ekip
görünümlerini, bir üyeyi kaldırmak kişisel görünümlerini siler. Silinmiş bir gelen kutusunu, kişiyi veya fikri
kullanan görünüm kalır ve 0 sayar ya da `count` içermez.

## Özel alanlar

Konuşmalarda ve kişilerde türlü değerler, listede filtreler ve bir değer olmadan kapatmayı engelleyen bir kural: [Özel alanlar](custom-fields.md). Tanımlamak için anahtarın `fields:manage` yetkisi olmalı.

## Hazır yanıtlar, etiketler ve gelen kutuları

Hazır yanıt, üyelerin yazarken eklediği, bir `shortcut`'ı olan kayıtlı bir metindir. `GET /v1/canned-replies` bunları
listeler (`?inbox_id=` bir gelen kutusunda sunulanları tutar); `POST`, `PATCH` ve `DELETE` bunları yönetir (yetki
`canned_replies:write`).

- **Gelen kutuları.** `inbox_ids`, bir yanıtı, bir [makroyu](#makrolar) veya bir [özel alanı](custom-fields.md#6-bir-alanı-bazı-gelen-kutularıyla-sınırlama) yalnızca
  bazı gelen kutularında sunar; en çok 100, `[]` her gelen kutusu demektir. Her kimlik görebildiğiniz bir gelen kutusu
  olmalıdır (`400 validation_failed`). Bazı gelen kutularıyla sınırlı bir anahtar ya da ajan yalnızca başka yerde
  sunulan bir öğeyi görmez ve kaydettiği şey göremediği kimlikleri korur. Bir gelen kutusunu silmek kimliğini her
  öğeden çıkarır ve yalnızca orada sunulan öğeleri siler.
- **Değişkenler.** Bir yanıt veya makro gövdesi `{{contact.name}}`, `{{contact.first_name}}`, `{{member.name}}`,
  `{{member.first_name}}` ve `{{inbox.name}}` taşıyabilir; `GET /v1/canned-replies/variables` bunları listeler
  (`conversations:read`). Yazma alanı, bir üye metni eklerken bunları doldurur. Başka bir `{{...}}` ya da başıboş `{{`
  veya `}}` `400 validation_failed` döner. Bir yanıt `variables` taşır: kullandığı anahtarlar.
- **Etiketlerin ve gelen kutularının** `description` alanı vardır (etiketlerde en çok 500, gelen kutularında 1000
  karakter); bir gelen kutusunun ayrıca ekibin yanıtladığı BCP 47 etiketleri olan `languages` (en çok 20) ve kaç
  e-posta, sohbet, uygulama ve API kanalı olduğunu söyleyen `channel_counts` alanı vardır.

## Makrolar

Makro, kayıtlı bir yanıt ile eylemlerdir: eklenecek ya da kaldırılacak etiketler, atanan kişi, durum,
erteleme veya öncelik. Bir mesajı makroyla göndermek, mesajı yazar ve eylemleri tek adımda uygular.
Makro `personal` (yalnızca sizin) ya da `shared` (tüm çalışma alanı) olur.

```sh
curl -X POST https://support.example.com/v1/macros \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"visibility": "shared", "name": "Refund done", "shortcut": "refund-done",
       "body": "Your refund is on its way.",
       "actions": {"add_labels": ["'$LABEL'"], "status": "closed"}}'

curl -X POST https://support.example.com/v1/conversations/$CONVERSATION/messages \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"kind": "message", "direction": "out", "body": "Your refund is on its way.", "macro_id": "'$MACRO'"}'
```

| Çağrı | Ne yapar |
|---|---|
| `GET /v1/macros` | Önce kişisel makrolarınız, sonra paylaşılanlar; her biri `position` ve ada göre: `{"items": [...]}`. Anahtar yalnızca paylaşılanları görür. |
| `POST /v1/macros` | Makro oluşturur: `visibility`, `name`, `shortcut` ve bir `body`, `actions` ya da ikisi; isteğe bağlı `position` (0 ila 10000). `201`. |
| `GET`, `PATCH`, `DELETE /v1/macros/{macroId}` | Makroyu okur, değiştirir veya siler. `PATCH` `name`, `shortcut`, `body` (`null` metni kaldırır), `actions` (tüm kümeyi değiştirir) ve `position` alır; görünürlük değişmez. |

Bir makroda `id`, `visibility`, `owner_member_id` (yalnızca kişisel), `name`, `shortcut`, `body`, `actions`,
`position`, `created_at` ve `updated_at` bulunur. `actions` şunları içerebilir:

| Eylem | Etki |
|---|---|
| `add_labels`, `remove_labels` | Etiket kimlikleri, her biri en fazla 50; bir etiket ikisinde birden olamaz. Silinen etiket makrodan düşer. |
| `assignee_id` | Atanacak üye; `null` atamayı kaldırır. Çıkarılan üye makrodan düşer. |
| `status` | `open`, `pending`, `snoozed` veya `closed`. `snoozed` için `snooze_minutes` gerekir. |
| `snooze_minutes` | 1 ila 525600; mesajın gönderildiği andan itibaren erteler ve `status: snoozed` anlamına gelir. |
| `priority` | Konuşmanın önceliği. |

Kısayol, paylaşılan makrolar arasında ve her üyenin kişisel makroları arasında benzersizdir
(`409 shortcut_taken`); bir hazır yanıtın kısayoluyla aynı olabilir. Bilinmeyen etiketler, üye olmayan bir
atanan, aynı etiketin hem eklenip hem kaldırılması, `snooze_minutes` olmadan `snoozed` ya da ne metni ne
eylemi olan bir makro `400 validation_failed` verir.

| Kim | Ne yapabilir |
|---|---|
| Oturum açmış her üye | Kendi kişisel makrolarını okur, oluşturur, değiştirir ve siler; paylaşılanları okur. |
| Sahipler ve yöneticiler | Ayrıca paylaşılan makroları oluşturur, değiştirir ve siler. Temsilciler `403 forbidden` alır. |
| Bağlı uygulamalar (OAuth) | Kişisel makrolar için `conversations:write`; paylaşılanlar için `canned_replies:write`. |
| API anahtarları | Paylaşılanları `conversations:read` ile okur; `canned_replies:write` ile yönetir (olmadan `403 insufficient_scope`). Kişisel makrolar: `403 member_session_required`. |

Başka bir üyenin kişisel makrosu ve başka bir çalışma alanının makrosu `404` verir.

### Makroyla göndermek

`POST /v1/conversations/{conversationId}/messages` iki isteğe bağlı alan alır (multipart isteğinde `then`
bir JSON dizesi olarak):

| Alan | Anlamı |
|---|---|
| `macro_id` | Bu makronun eylemlerini mesajla birlikte uygular. Paylaşılan makrolar anahtarlarla çalışır. |
| `then` | Makrodan sonra alan alan uygulanan bir `ConversationUpdate`: `then.status` makronun durumunun ve ertelemesinin yerine geçer, `then.labels` etiketlerin yerine geçer (makronun eklemeleri ve kaldırmaları dahil). |

Mesaj ve değişiklikler tek bir işlemdir. Mesaj reddedilirse (geçersiz anma, teslimat reddi) hiçbir şey
uygulanmaz; bir eylem reddedilirse (`then` içinde gelen kutusuna erişimi olmayan bir atanan, geçmişte bir
erteleme) mesaj da yazılmaz. İstisna, makronun kendi atananıdır: o üye çıkarılmışsa veya gelen kutusuna
erişimini kaybetmişse yanıt ve diğer eylemler geçer, atanan atlanır. Her iki alan da anahtarlar ve
token'lar için `conversations:write` gerektirir, taslakta reddedilir (`400 validation_failed`) ve tekrarlanan
bir `client_id` kayıtlı mesajı döndürdüğünde yeniden uygulanmaz. Erteleme, gönderimin sunucu
zamanından başlar.

Konuşmanın zaman çizelgesinde mesajdan hemen sonra `macro` (`id`, `name`) taşıyan ve atanan atlandıysa
`skipped: ["assignee"]` içeren bir `macro_applied` olayı, ardından olağan `assigned`, `status_changed` ve
`labels_changed` olayları görünür. Öncelik değişikliklerinin zaman çizelgesi olayı yoktur.

### Bir makroyu önizleme

`POST /v1/macros/{macroId}/preview` bir `conversation_id` ile makroyu uygulamanın ne yapacağını gösterir ve hiçbir şey
yazmaz: o konuşmanın kişisi için değişkenleri doldurulmuş `body`, `changes` (göndereceği güncelleme, `labels` ortaya
çıkan tüm küme olarak) ve `skipped` (bırakacağı eylemler; örneğin gelen kutusuna erişimi olmayan bir atanan). Bir anahtar
ya da uygulama üye yerine gelen kutusunun adını alır. `conversations:read` ister; göremediğiniz bir makro ya da konuşma
`404` döner. Yalnızca başka gelen kutularında sunulan bir makro (`inbox_ids`) burada ve onunla gönderirken
`409 macro_inbox` döner.

[MCP](mcp.md) asistanları makroları `list_macros` ile okur; araçlar hiçbir zaman makro uygulamaz. Bir makronun
`body` metnini `draft_reply` ile kullanın.

## Başvuru

### Yetkiler

Gereken yetki olmadan yapılan çağrı `403 insufficient_scope` döner.

| Yetki | İzin verdiği |
|---|---|
| `conversations:read` | Konuşmalar, mesajlar, ekler, etiketler, hazır yanıtlar, olay akışı ve gerçek zamanlı bağlantı |
| `conversations:write` | Durum, atanan kişi, erteleme, öncelik, etiketler; konuşmaları taşıma ve toplu güncelleme |
| `conversations:delete` | Konuşmaları Çöp kutusuna taşıma, geri alma, Çöp kutusunu listeleme. Başka hiçbir yetkiye dahil değildir: adıyla verin. Yalnızca sahiplerin ve yöneticilerin anahtarlarına ve bağlı uygulamalarına sunulur. |
| `conversations:export` | `/v1/conversation-exports`: konuşmaları mesajlarıyla birlikte JSON ya da CSV içeren bir ZIP olarak dışa aktarma, dışa aktarmaları listeleme, indirme ve silme. Başka hiçbir yetkiye dahil değildir: adıyla verin. Yalnızca sahiplerin ve yöneticilerin anahtarlarına ve bağlı uygulamalarına sunulur; gelen kutularına sınırlı bir anahtar yalnızca onları dışa aktarır. |
| `messages:write` | Mesajlar ve taslaklar: oluşturma, düzenleme, atma |
| `messages:redact` | [Bir mesajın içeriğini kaldırma](#bir-mesajı-kaldırma). Başka hiçbir yetkiye dahil değildir: adıyla verin. |
| `drafts:send` | `messages:write` ile birlikte taslak gönderme |
| `notes:write` | Notlar |
| `contacts:read` | Kişiler, aramalar, çevrimiçi durumu |
| `contacts:write` | Kişi oluşturma, güncelleme, silme ve birleştirme |
| `inboxes:read` | Çalışma alanı, üyeler, gelen kutuları, kanallar |
| `inboxes:manage` | Gelen kutularını ve kanalları oluşturma, değiştirme ve silme, gelen kutusu erişimi, gizli anahtarlar |
| `labels:write` | Etiketler |
| `canned_replies:write` | Hazır yanıtlar |
| `webhooks:manage` | Webhook'lar, teslimatları ve denemeleri |
| `workspace:manage` | Çalışma alanı ayarları ve kullanım |
| `migrations:manage` | [Bir posta kutusunu Yuva'ya taşıma](migrate.md): tespit, oluşturma, bağlama, tarama, başlatma, bitirme, aktarılan geçmişi kaldırma. Asistan hesaplarına ve gelen kutularıyla sınırlı anahtarlara asla verilmez. |
| `analytics:read` | [Analitik](analytics.md#api): mülkler, rakamlar, canlı, durum |
| `analytics:write` | [Sunucu tarafı olayları](analytics-server.md) gönderme (`POST /v1/analytics/properties/{propertyId}/events`). Yalnızca API anahtarları; OAuth istemcilerine asla sunulmaz. |
| `analytics:manage` | Mülk oluşturma, değiştirme ve silme, anahtarlarını yenileme, verilerini silme. Asistan hesaplarına ve gelen kutularıyla sınırlı anahtarlara asla verilmez. |
| `status:read` | [Durum sayfaları](status-pages.md): sayfalar, bileşenler, olaylar, bildirimler, monitörler ve kontrolleri |
| `status:manage` | Durum sayfalarını değiştirme, durum ayarlama, olay güncellemesi gönderme, monitörleri yönetme, konuşmaları olaylara bağlama ve onlara yanıt verme. `status:read` içermez. |
| `help:read` | [Yardım merkezleri](help-center.md): merkezler, koleksiyonlar, taslakları ve revizyonlarıyla makaleler, arama, rapor |
| `help:write` | Koleksiyon ve makale oluşturma ve değiştirme, taslak kaydetme, görsel yükleme |
| `help:publish` | Yardım makalelerini yayınlama, yayından kaldırma ve yayımlanmış olanları silme; `inboxes:manage` ile birlikte, yapay zekâ temsilcisinin müşterilere söyleyebileceği metinleri yazma. Başka hiçbir yetkiye dahil değildir: adıyla verin. |
| `roadmap:read` | [Yol haritası panoları](roadmap-board.md): panolar, aşama geçmişi, bağlı geri bildirimlere yanıtın sonucu |
| `roadmap:write` | Pano oluşturma, değiştirme ve silme, geri bildirimleri fikirlere bağlama, bağlı geri bildirimlere yanıt. Fikirleri okumak ve bağlamak ayrıca `conversations:read` ister. |
| `roadmap:stage` | Bir fikrin aşamasını taşıma; bağlı geri bildirimlerinin ilerlemesini atar. Başka hiçbir yetkiye dahil değildir: adıyla verin. |
| `changelog:read` | [Yenilikler](whats-new.md): değişiklik günlükleri, taslaklı kayıtlar, önizleme |
| `changelog:write` | Kayıt ve çeviri yazma, görsel yükleme |
| `changelog:publish` | Değişiklik günlüğü oluşturma, değiştirme ve silme; yayındaki kayıtları yayınlama, zamanlama, yayından kaldırma ve silme. Başka hiçbir yetkiye dahil değildir: adıyla verin. |
| `audit:read` | `GET /v1/audit-log`, [denetim günlüğü](operations.md#denetim-günlüğü). Başka hiçbir kapsama dahil değildir: adıyla verin. Yalnızca bir sahip anahtara verebilir, gelen kutularına sınırlı bir anahtar bunu tutamaz. Yalnızca anahtarı oluşturan üye hâlâ sahip olduğu sürece çalışır. `yuva api-key create` adını vermezseniz bunu eklemez. |
| `fields:manage` | [Özel alan](custom-fields.md) tanımlarını oluşturma, değiştirme ve silme. Yalnızca sahipler ve yöneticiler; gelen kutularıyla sınırlı bir anahtar bunu taşıyamaz. Başka hiçbir yetkiye dahil değildir: adıyla verin. Değer yazmak için `conversations:write` veya `contacts:write` gerekir. |
| `views:write` | [Kayıtlı görünümleri](#kayıtlı-görünümler) kaydetme, değiştirme, sıralama ve silme. Okumalar dahil her görünüm uç noktası ayrıca `conversations:read` ister. |
| `automations:read` | [Otomasyon kurallarını](automation.md) ve günlüklerini okuma |
| `automations:manage` | Otomasyon kurallarını oluşturma, değiştirme, sıralama ve silme. Yalnızca sahipler ve yöneticiler; gelen kutularıyla sınırlı bir anahtar bunu taşıyamaz. Başka hiçbir yetkiye dahil değildir: adıyla verin. |
| `reports:read` | [Raporlar](reports.md) ve CSV dışa aktarımı, çağıranın görebildiği gelen kutuları üzerinden |
| `integrations:read` | `GET /v1/issue-integrations` ve tek bir entegrasyon: [GitHub ve Linear](issue-trackers.md) bağlantıları, hiçbir zaman bir belirteç değil. |
| `integrations:manage` | GitHub ve Linear bağlamak, değiştirmek, bağlantıyı kesmek, yeni webhook gizli değeri üretmek. Gelen kutularına sınırlı bir anahtar bunu tutamaz. |
| `issues:write` | Geri bildirim ve fikirlerde GitHub ve Linear kayıtları oluşturmak, bağlamak ve bağlantıyı kaldırmak (`/v1/conversations/{id}/issues`, `/v1/discussions/{id}/issues`), `conversations:read` ile birlikte. |
| `feedback:write` | `POST /v1/feedback` |

### OAuth istemcileri

| Kural | Ayrıntı |
|---|---|
| Kaynak | Üye uygulaması olmayan bir istemci yalnızca `resource=<YUVA_PUBLIC_URL>/mcp` isteyebilir. `<YUVA_PUBLIC_URL>`, yani tüm API istenirse yönlendirmede `error=invalid_target` ile reddedilir; sunucu `/mcp`'ye geri düşmez. |
| Eski izinler | Böyle bir istemcinin 0.1.0'dan önce `<YUVA_PUBLIC_URL>` için verilmiş izni `/v1` erişimini korur ama her asistan gibi, **Botlar gönderebilir** açık değilse taslak olarak iletir. |
| `redirect_uri` | Yetkilendirme isteği bir tane taşıdıysa token isteği onu birebir yinelemelidir; yoksa `400 invalid_grant`. |
| Varlık | Bir üye, yalnızca kendi oturumu ya da bir üye uygulaması üzerinden çevrimiçi sayılır (otomatik atama ve varlık için); API anahtarı ya da asistan üzerinden asla. |

### Üye uygulamaları

Üye uygulaması bir üye olarak giriş yapar ve onun adına çalışır: üyenin rolüyle ve gelen kutularıyla; yazdığı
hiçbir şeyde `via` olmaz. Yuva'nın kendi iOS ve Android uygulamaları yerleşik üye uygulamalarıdır; operatör
[`YUVA_MEMBER_APPS=off`](configuration.md#sunucu) ayarlamadıkça giriş yapabilirler. Operatör başkalarını
[`YUVA_OAUTH_FIRST_PARTY_CLIENTS`](configuration.md#sunucu) içinde listeleyebilir.

| Kural | Ayrıntı |
|---|---|
| Uygulamalar giriş yapabilir mi? | Uygulamalar açıkken ve panel sunulurken `GET /v1/version` yanıtında `member_apps` bulunur (`api`, sözleşme sürümü, ve `push`). |
| Yerleşik istemciler | `yuva_client_ios` ve `yuva_client_android`, yönlendirme adresi `yuva://oauth/callback`. `scope` ne isterse istesin `conversations:read`, `conversations:write`, `messages:write`, `messages:redact`, `drafts:send`, `notes:write`, `contacts:read`, `contacts:write` ve `inboxes:read` alırlar. Daha azıyla çalışamazlar: birini dışarıda bırakan bir onay `400 validation_failed` ile reddedilir. Listelenen bir istemci, istediği yetkilerden üyenin rolünün izin verdiklerini alır; onay sayfası seçim sunmaz. |
| `GET /oauth/authorize` | Ayrıca `device_name` (1 ile 100 karakter, onay sayfasında gösterilir) ve `workspace_id` (orada önceden seçilir; kişi üyesi değilse yok sayılır) alır. |
| Sınırlama yok | `drafts_only` ya da `inbox_ids` içeren bir onay `400 validation_failed` ile reddedilir. |
| Token yanıtı | Ayrıca `workspace_id` ve `member_id` taşır: token'ın `GET /v1/me` içinde hangi üyelik adına çalıştığı. Token yalnızca o çalışma alanında çalışır; `Yuva-Workspace` içinde başka bir alan `403 workspace_mismatch` döndürür. |
| Anahtardan fazlası | Giriş yapan kişi (`GET` ve `PATCH /v1/me`, profil resimleri, çalışma alanı logoları), okundu ve okunmadı, sabitleme, yıldız, yazıyor bilgisi, gönderimi zamanlama, zamanını değiştirme ve iptal etme (`send_at`), bahsetmeler, bildirim akışı, bildirim ayarları ve imzalar, üyenin kendi adreslerini listeleme ve kişinin [giriş yapmış uygulamaları](#giriş-oturumları). Konuşma gösterenler `conversations:read`, imza değiştirmek `messages:write` ister. Listelenen bir istemci yalnızca kendi oturumunu kapatabilir. |
| Asla | Üyeler, davetler, API anahtarları, tek oturum açma, geçiş anahtarları, oturumlar, diğer bağlı uygulamalar ve hesabı ya da çalışma alanını silme: `403 member_session_required`. |
| Tek oturum açma | Tek oturum açma oturumundan onaylanan bir uygulama `GET /v1/me` içinde yalnızca o çalışma alanını görür ve kişinin her yerde geçerli bilgilerini değiştiremez (`403 sso_session_scope`). Böyle bir oturum gibi, onaydan sonra 30 gün açık kalır; ardından yenileme `400 invalid_grant` döndürür ve kişi sağlayıcı üzerinden yeniden giriş yapar. |
| Cihaz başına bir izin | Her giriş, `device_name` ile adlandırılan ayrı bir izindir: birini iptal etmek üyenin diğer cihazlarını etkilemez. Bir üyenin bir çalışma alanında en çok 20 izni olur; sonraki giriş, en uzun süredir kullanılmayan cihazdan çıkış yapar. Her yeni giriş kişiye e-postayla bildirilir. |
| Push | Uygulama 32 rastgele baytlık bir anahtar üretir ve cihazını `POST /v1/me/devices` ile kaydeder (`platform`, `environment`, `token`, `app_id`, `key`; bir oturum `403 member_app_required` alır). Bundan sonra [Web Push](configuration.md#web-push) tarayıcılara ne gönderiyorsa aynı ayarlarla onu alır. İçerik 12 baytlık nonce, AES-256-GCM şifreli metni ve etiketin base64 hâlidir; ek veri cihazın `id` değeridir. İçinden bir `PushNotification` ve üyenin okunmamış sayısı `badge` çıkar. `GET /v1/me/devices`, `DELETE /v1/me/devices/{deviceId}` ve `POST /v1/me/devices/{deviceId}/test` üye oturumunu da kabul eder. `conversations:read` yetkisi olmayan bir uygulamaya push gitmez. Uygulamadan çıkış yapmak cihazını siler. [`YUVA_PUSH_RELAY=off`](configuration.md#sunucu) ise `404 push_disabled` döner. |
| Yenileme token'ları | 90 gün geçerlidir ve her yenilemede uzar (diğer istemcilerde 30 gün). Yanıt kaybolduysa aynı yenileme token'ı, yerine verilen henüz kullanılmamışken 60 saniye içinde yeniden gönderilebilir: uygulama yeni bir çift alır, kaybolan çift geçersiz olur. Daha sonraki her tekrar ya da kaybolan yenileme token'ının sonradan kullanılması `400 invalid_grant` döndürür ve cihazdan çıkış yapar; bu yüzden yenilemeleri tek tek yapın. |
| `Idempotency-Key` | İzne değil üyeye aittir; yeniden giriş yaptıktan sonraki bir deneme iki kez göndermez. |

### Giriş oturumları

Bir üye kendi oturumlarını görür ve sonlandırır; bunun için üye oturumu gerekir (anahtarlar ve bağlı
uygulamalar `403 member_session_required` alır). `/v1/me/apps` çağrıları üye uygulamasının token'ını da kabul eder.

| Çağrı | Yaptığı |
|---|---|
| `GET /v1/me/sessions` | `{"items": [...]}`, en son görülen başta. Her birinde `id`, `method` (`code`, `passkey` ya da `sso`), `current`, `device` (ör. `Firefox on Linux`; bilinmiyorsa yok), `user_agent`, `created_at`, `last_seen_at` (en çok dakikada bir güncellenir) ve `expires_at` bulunur. |
| `DELETE /v1/me/sessions` | Kişinin diğer tüm oturumlarını, push abonelikleri ve okuyucu token'larıyla birlikte sonlandırır, üye uygulamalarından her çalışma alanında çıkış yapar ve `{"revoked": n, "apps_revoked": n}` döndürür. Canlı güncellemeler bir dakika içinde kapanır. |
| `GET /v1/me/apps` | `{"items": [...]}`: kişinin her çalışma alanında giriş yapmış üye uygulamaları, en son kullanılan başta. Her birinde `id`, `client_name`, `device_name`, `workspace_id`, `workspace_name`, `created_at`, `last_used_at` (ilk istekten önce yok) ve `current` bulunur. |
| `DELETE /v1/me/apps/{grantId}` | Bir uygulamadan çıkış yapar: `204`; kişinin değilse ya da çıkış zaten yapıldıysa `404 not_found`. |

Bir passkey'i kaldırmak (`DELETE /v1/me/passkeys/{passkeyId}`) diğer oturumları da sonlandırır ve uygulamalardan
çıkış yapar. Tek oturum açma ile yapılmış bir oturum yalnızca kendini ve kendi çalışma alanının uygulamalarını
listeler; diğer oturumları sonlandıramaz (`403 sso_session_scope`).

### Anahtarlar

| Ayar | Ayrıntı |
|---|---|
| Yetkiler, gelen kutuları | Oluştururken sabitlenir. Gelen kutusuyla sınırlı bir anahtar `inboxes:manage`, `webhooks:manage` ya da `workspace:manage` alamaz. |
| Son kullanma | İsteğe bağlı, sabit. Sonrasında `401 api_key_expired`. |
| Ad, bot adı, avatar | Anahtarın yazdıklarında görünür. `PATCH /v1/api-keys/{id}` ile değiştirilir. |

### Taslaklar

| Çağrı | Yaptığı |
|---|---|
| `PATCH /v1/messages/{id}` | Bir taslağı düzenler. |
| `DELETE /v1/messages/{id}` | Taslağı atar. |
| `POST /v1/messages/{id}/send` | Taslağı gönderir; `sent_by` gönderenin kim olduğunu söyler. |

Taslak olmayan bir mesajda: `409 not_a_draft`. Taslaklar `draft.created`, `draft.updated` ve
`draft.deleted` olaylarını üretir.

### Olay akışı ve gerçek zamanlı bağlantı

| Kural | Ayrıntı |
|---|---|
| Saklama | 7 gün. Daha eski bir konum `410 cursor_expired` döner; gerçek zamanlı bağlantı `resync_required` gönderir. Yeniden yükleyin ve `GET /v1/events/latest`'ten tekrar başlayın. |
| `after=0` | Saklanan en eski olaydan başlar. |
| Sayfalar | `has_more` true iken `limit`'ten az olay içerebilir. |
| Yetkiler | `conversations:read`; kişi olayları için ayrıca `contacts:read`. |
| Yazıyor | `typing` çerçevelerinin `id`'si yoktur ve tekrar oynatılmaz. |
| Akış | `feed.changed` (boş `data`) yalnızca [akışı](account.md#bildirim-akışı) değişen üyeye, değişiklik kaydedildikten sonra gider. `id`'si yoktur, saklanmaz ve tekrar oynatılmaz: geldiğinde ve yeniden bağlanınca `GET /v1/me/feed` çağrısını yeniden yapın. |

### Konuşmaları silme

`DELETE /v1/conversations/{conversationId}` bir konuşmayı Çöp kutusuna taşır. Bunu yalnızca sahipler ve
yöneticiler ile `conversations:delete` yetkisi olan anahtarlar ve bağlı uygulamalar yapabilir; temsilciler
`403 forbidden` alır. Gelen kutularıyla sınırlı bir anahtar yalnızca o gelen kutularında silebilir.
`yuva api-key create` yetkiyi siz adlandırmadıkça vermez.

| Kural | Ayrıntı |
|---|---|
| Çöp kutusu | Konuşma ekip, kişi, uygulamalar ve asistanlar için tüm listelerden, sayımlardan, aramalardan ve rakamlardan kaybolur; kimse onu değiştiremez. İki kez yapmak bir şey değiştirmez. |
| Çöp kutusunu görme | `GET /v1/conversations?trashed=true`; sahipler, yöneticiler ve `conversations:delete` içindir. Konuşmada `trashed_at` ve `deletes_at` olur. |
| Geri alma | 30 gün içinde `POST /v1/conversations/{conversationId}/restore`; durumu, atanan kişisi ve etiketleriyle geri gelir. Sonrasında `409 trash_expired` yanıtı alınır. |
| 30 gün sonra | Saatlik temizlik onu mesajları, ekleri ve saklanan dosyalarıyla kalıcı olarak siler. |
| Birçoğu birden | `POST /v1/conversations/bulk` ile yalnızca `trashed: true` veya `false`, en fazla 100. |
| Kişi yeniden yazarsa | E-posta, sohbet veya uygulamadan yeni bir konuşma başlar; Çöp kutusundaki konuşma asla yeniden açılmaz. |

Panelde sahipler ve yöneticiler Sil'i konuşmanın menüsünde ve bir seçim için bulur, kısayol `#`'dir; geri almak
için Çöp kutusu sekmesi vardır.

Webhook'lar `conversation.trashed` ve `conversation.restored` (konuşma ve kişi) olaylarını, 30 gün sonra da
yalnızca `id`, `inbox_id` ve `contact_id` taşıyan `conversation.deleted` olayını gönderir.
[Denetim günlüğü](operations.md#denetim-günlüğü) her konuşmayı kimin Çöp kutusuna taşıdığını veya geri aldığını,
son silmeyi ise sistemin yaptığını kaydeder.

### Bir mesajı kaldırma

`POST /v1/messages/{messageId}/redact` tek bir mesajın veya notun içeriğini kaldırır ve konuşmada bir satır bırakır:
zamanıyla birlikte "<ad> tarafından kaldırıldı". Yanıt, mesajla birlikte `200` döner; mesajda `redacted_at`,
`redacted_by`, boş bir `body` olur, `html`, ek, kart ve bahsetme olmaz. Sahipler ve yöneticiler her mesajı
kaldırabilir, diğer üyeler yalnızca kendi yazdıkları mesaj ve notları (`403 forbidden`). Anahtarın `messages:redact`
yetkisi olmalıdır ve görebildiği her mesajı kaldırabilir; `yuva api-key create` yetkiyi siz adlandırmadıkça vermez.

| Kural | Ayrıntı |
|---|---|
| Kaldırılan | Metin, HTML, ekler ve saklanan dosyaları; e-postada ayrıca konu, başlıklar ve özgün ileti; hepsi tek adımda. Dosyaları hemen ardından bir iş siler. |
| Kalan | Yazar, zaman, konuşmadaki yer ve e-postada gönderim durumu. |
| Diğer kopyalar | Önceki olaylar, saklanan webhook teslimatları ve önizlemeler içeriği kaybeder; mesaj aramadan çıkar. |
| Kişinin alıntısı | Kişinin sonraki bir e-postası kaldırılan bir e-postayı yanıtlayıp tamamını alıntılıyorsa, alıntı ve o e-postanın özgün hali de kaldırılır; yeni yazdıkları kalır. Kısmi alıntı kalır. |
| İlk mesaj | Bir geri bildirimin ilk mesajı kaldırılırsa `feedback.text` temizlenir; bir konuşmanın konusunu veren e-posta kaldırılırsa konu temizlenir. İkisi de `conversation.updated` gönderir. |
| Henüz gönderilmemiş e-posta | Sıradaki e-posta gönderilmez ve `failed` görünür. |
| Gönderilmiş e-posta | Alıcının posta kutusunda kalır: Yuva onu geri alamaz. |
| Yeniden | Kaldırılmış bir mesajı yeniden kaldırmak onu değişmeden döndürür. |
| Kaldırılamayanlar | Taslak (`DELETE` ile atın) ve zaman çizelgesi olayı `409 not_redactable` döner. Çöp kutusundaki bir konuşma `404` döner. |

Webhook'lar eski içerik olmadan [`message.redacted`](webhooks.md#olaylar) gönderir; elinizdeki kopyaları silin.
[Denetim günlüğü](operations.md#denetim-günlüğü) her kaldırmayı kaydeder, metni asla.
Panelde **Kaldır**, sahipler, yöneticiler ve yazarı için her mesaj ve notta bulunur. Onay penceresi sonucu söyler;
gönderilmiş bir e-postanın alıcının posta kutusunda kaldığını da belirtir. Odaktaki bir mesajda `Delete` tuşu da aynı
pencereyi açar. Konuşmayı açık tutan herkes, zamanıyla birlikte "<üye> tarafından kaldırıldı" satırını canlı görür.


### Idempotency

`/v1` ve `/client/v1` üzerindeki her kimlik doğrulamalı `POST`, `Idempotency-Key` kabul eder (1 ile
255 arası yazdırılabilir ASCII karakter); çağıran başına 24 saat saklanır. `5xx` yanıtları
saklanmaz. Giriş, kişi oturumu isteği ve `/v1/me/…` bunu yok sayar.

| Yeniden deneme | Yanıt |
|---|---|
| Aynı anahtar, aynı istek | İlk yanıt, `Idempotent-Replayed: true` ile |
| Aynı anahtar, farklı istek | `409 idempotency_key_reused` |
| Aynı anahtar, ilki hâlâ çalışıyor | `409 idempotency_key_in_use` |

### Yalnızca API sunan sunucular

| Değişken | Etkisi |
|---|---|
| `YUVA_PANEL=off` | Panel ve OAuth onay sayfası yok; API anahtarları çalışmaya devam eder. |
| `YUVA_WIDGET=off` | `/yuva.js` ya da `/yuva-chat.js` yok; kişi API'si kalır. |

Bkz. [Yapılandırma](configuration.md#sunucu).
