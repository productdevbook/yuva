# Destek iş akışı

Konuşma numaraları, öncelik, erteleme, takipçiler, bölme, dökümler ve dışa aktarma: bir destek ekibinin işi
dağıtmak ve hiçbir şeyi kaçırmamak için kullandığı araçlar.

## Konuşma numaraları

Her konuşmanın `#1234` gibi bir numarası vardır; listede ve konuşmanın üstünde görünür. Konuşmayı açmak için
`#1234` diye arayın; birleştirilmiş bir konuşma, içine birleştirildiği konuşmayı açar. Spam veya çöp
kutusundaki bir konuşma yalnızca o görünümden bulunur.

Müşteriler numarayı sohbette ve uygulamalarda görmez. E-postada vermek için kayıtlı bir yanıta, makroya veya
[kural yanıtına](automation.md#yanıttaki-değişkenler) `#{{conversation.number}}` yazın. Henüz konuşması olmayan
yeni bir e-postada boş kalır.

## Öncelik

Bir konuşma `Acil`, `Yüksek`, `Normal` veya `Düşük` olur.

- Konuşmadan (`v` tuşu), seçtiğiniz konuşmalar için toplu olarak ya da bir
  [kuralla](automation.md#4-eylemler) ayarlayın. Bir [SLA politikası](sla.md) önceliğe göre eşleşebilir.
- Gelen kutusunda **Öncelik** ile filtreleyin ve **En yüksek öncelik önce** ile sıralayın.
- Seçim bir **Ekip**'e de verilebilir ya da **Ekip yok** yapılabilir. Ekibin erişemediği bir gelen kutusundaki
  konuşmalar reddedilir ve seçili kalır.

## Erteleme

Bir erteleme süresi dolduğunda, siz yanıtlayana veya durumunu değiştirene kadar konuşmada **Ertelemeden
döndü** yazar. Konuşma, atanan kişi için, yoksa erteleyen üye için okunmadı olarak işaretlenir; o kişiye
[bildirim](#bildirimler) de gider. Müşterinin mesajıyla yeniden açılan konuşmada bu işaret olmaz.

## Takip

Size atanmamış bir konuşmadan haberdar olmak için konuşmanın menüsünden **Takip et**'i seçin (`+` tuşu).
Takipçiler konuşmanın yanında listelenir; kendinizi yalnızca siz ekleyip çıkarabilirsiniz.

Otomatik takip için Ayarlar → Siz → Bildirimler altında **Yanıt verdiğimde ya da not yazdığımda** veya **Biri
beni bir notta andığında** seçeneğini açın. İkisi de siz açana kadar kapalıdır.

## Bildirimler

Her tür için anlık bildirim, e-posta, ikisi birden veya hiçbiri seçeneklerinden birini Ayarlar → Siz →
Bildirimler altında, istersen gelen kutusu başına, seçin.

| Tür | Varsayılan | Ne zaman haber verilir |
|---|---|---|
| Ertelenen bir konuşma geri döner | Anlık | Size atanmış bir konuşmanın ya da kimseye atanmamışken sizin ertelediğiniz bir konuşmanın ertelemesi biter. |
| Takip ettiğim bir konuşmada hareket | Anlık | Kişi yazar ya da başka biri yanıtlar veya not yazar. |
| Bir yanıt teslim edilemedi | Anlık ve e-posta | Gönderdiğiniz bir mesaj ya da sorumlu olduğunuz bir konuşmadaki bir mesaj teslim edilemez veya geri döner. |
| Bir konuşma ekibime atandığında | Anlık | Konuşma ekibinize verilir ve kimse atanmamıştır. Sonraki mesajları da erişimi olan herkese değil, ekibe gider. |
| Bir konuşma kötü olarak değerlendirildiğinde | Anlık ve e-posta | Konuşma size atanmıştır ya da kimse atanmamışken son yanıtı siz vermişsinizdir. |

İlgili konular:

- [SLA uyarıları ve ihlalleri](sla.md#üye-bildirimleri) ve [kapalı günler](sla.md#kapalı-günler).
- [Gönderemeyen bir kanal](email.md#kanal-gönderemediğinde) ve Yuva'nın [kapattığı](webhooks.md#teslimat) bir
  webhook, sahiplere ve yöneticilere bildirilir.
- Kendi sistemleriniz [`message.failed` webhook'unu](webhooks.md#olaylar) dinleyebilir.

## Konuşmayı bölme

Müşteri yeni bir konu açtığında onu kendi konuşmasına taşıyın: müşterinin mesajlarından birinde
**Buradan böl…** seçeneğini seçin (`%` tuşu), yalnızca o mesajı ya da onu ve sonraki tümünü taşıyın, isterseniz
bir konu girin.

- Yeni konuşma açıktır; kişisi, gelen kutusu, önceliği, ekibi, etiketleri ve alanları aynıdır, numarası
  yenidir. Takipçiler kopyalanmaz. İki zaman çizelgesi birbirine bağlantı verir.
- Kimseye bildirim gitmez; kurallar ve otomatik yanıtlar çalışmaz.
- Kendi mesajlarınızı veya notlarınızı tek başına ayıramaz, geride hiçbir şey bırakamazsınız. Geri bildirim,
  spam, çöpteki ve gönderilmemiş konuşmalar bölünemez. Kişisel posta kutusunda yalnızca sahibi bölebilir.
- Geri alma yoktur; ikisini tekrar bir araya getirmek için [birleştirin](headless.md#konuşmaları-birleştirme).

## Döküm gönderme

Konuşmanın menüsündeki **Dökümü e-postayla gönder…** (`&` tuşu), kişiye adreslerinden birine bir kopya
gönderir. Gelen kutusunda gönderebilen bir [e-posta kanalı](email.md) olmalıdır. Döküm son 200 mesajı içerir;
notlar, taslaklar ve iletmeler yoktur. Konuşma başına saatte en çok 3 döküm gider.

Sohbet ziyaretçileri kendi kopyalarını isteyebilir: [Konuşma dökümleri](widget.md#konuşma-dökümleri). API,
[Konuşma dökümü gönderme](email.md#konuşma-dökümü-gönderme) altında anlatılır. Mobil uygulamalarda döküm yoktur.

## Kayıtlı yanıt ve makrolara dosya ekleme

Kayıtlı bir yanıtın veya makronun **Ekler** bölümüne en çok 10 dosya ekleyin. Dosyalar Kaydet düğmesinden ayrı
olarak hemen eklenir ve kaldırılır. Yanıtı eklemek dosyaları mesajınıza koyar; göndermeden önce istediğinizi
kaldırabilirsiniz. Bir mesaj toplamda 10 dosya alır; gönderilmiş mesajlar kendi kopyasını korur.

## Konuşmaları dışa aktarma

Sahipler ve yöneticiler Ayarlar → Çalışma alanı → Dışa aktarmalar altında dışa aktarır. JSON veya CSV seçin,
isterseniz bir gelen kutusu, bir kişi, bir tarih aralığı ve **Dahili notları dahil et** seçeneğini
(iletmeleri de ekler) belirleyin.

- İndirilen dosya bir ZIP'tir, 7 gün saklanır. Eklerin yalnızca adı yer alır.
- Spam, çöp kutusu, kişisel posta kutuları ve taslaklar dışarıda kalır.
- Aynı anda bir dışa aktarma çalışır, 24 saatte en çok 5 tane. Bir kişiyi, bir konuşmayı kalıcı olarak ya da
  bir mesajı silmek mevcut dışa aktarmaları siler.

## API

| İstek | Yaptığı | Yetki |
|---|---|---|
| `GET /v1/conversations?number=1234` | Numaraya göre konuşma bulur. | `conversations:read` |
| `GET /v1/conversations?priority=urgent,high&sort=priority` | Önceliğe göre filtreler ve sıralar. | `conversations:read` |
| `POST /v1/conversations/bulk` | Birçok konuşmada `priority` veya `team_id` ayarlar. | `conversations:write` |
| `PUT`, `DELETE /v1/conversations/{conversationId}/follow` | Takip eder ve bırakır; `?following=true` takip ettiklerinizi listeler. Üyeler ve OAuth belirteçleri, API anahtarları değil. | `conversations:read` |
| `PATCH /v1/me/notifications` | `follow_on_reply`, `follow_on_mention` ve yukarıdaki türler. | Üye oturumları |
| `POST /v1/conversations/{conversationId}/split` | `message_id`, `include_later`, `subject`. | `conversations:write` |
| `POST /v1/conversations/{conversationId}/transcript` | `to`, kişinin adreslerinden biri. | `conversations:read`, `messages:write` |
| `POST /v1/conversation-exports`, `GET …/{exportId}/download` | `format`, `inbox_id`, `contact_id`, `since`, `until`, `include_notes`. | `conversations:export` |

Anahtarlar ve yetkiler [Headless](headless.md#yetkiler) sayfasında, asistanlar [MCP](mcp.md) sayfasında
anlatılır.
