# Kişiler

Kişi; size yazan, sohbet eden ya da uygulamanız veya bir dosya aracılığıyla eklenen birisidir. Panelin Kişiler bölümü
onları listeler ve yaptığı her şey `/v1/contacts` altında API'ye açıktır. Bu rehber kişileri bulmayı, kopyaları ve
birleştirmeyi, bir kişinin zaman çizelgesini, kayıtlı kişi görünümlerini ve bir CSV dosyasından kişi içe aktarmayı
anlatır. Müşteri mesajları ve notlar [Headless](headless.md) içinde, listeler ve rıza [Posta listeleri](lists.md)
içinde anlatılır.

## 1. Kişileri bulma

`GET /v1/contacts` kişileri en yeni önce ya da `sort=last_seen` ile en son etkin olan önce listeler. `q` adlarda,
e-posta adreslerinde ve harici kimliklerde arar; `kind` `known` (bir e-posta adresi ya da harici kimlik) veya
`visitor` (hiçbiri); `has_open` görebildiğiniz açık bir konuşması olan ya da olmayan kişileri tutar; `inbox_id` ve
`product_inbox_id` bir gelen kutusunun ya da ürünün kişilerini tutar. `contacts:read` ister. `lists:read` ile her
kişi ayrıca üyesi olduğu listeleri veren `list_ids` taşır. Her kişide `online` vardır: kişinin canlı sohbete bağlantısı son 75 saniyede
görüldüyse doğrudur, `GET /v1/contacts/{contactId}/presence` ile aynı kural.

Uygulamanızın [kimlik](identity.md) ile gönderdiği şeylere göre süzmek için `attribute.<key>=<value>` verin, örneğin
`attribute.plan=pro`. Bir kişi, o öznitelik tam olarak o değeri tutuyorsa eşleşir. Bir [kişi özel alanı](custom-fields.md#3-kişiler)
olan anahtar türüne göre karşılaştırılır (sayı ya da `true` ve `false`); başka her anahtar saklanan metinle ve değer
sayı ya da mantıksal değer gibi okunuyorsa onunla da eşleşir. En fazla 10 anahtar kullanın, her biri bir kez, hepsi
eşleşmeli. Harf, rakam, `_`, `.` ve `-` dışında karakter içeren (en çok 64) bir anahtar, tekrarlanan bir anahtar veya
alana uymayan bir değer, `field` ile `400 validation_failed` döner.

`GET /v1/contacts/counts` aynı süzgeçler altında sekmelerin arkasındaki sayıları verir: `total`, `known`, `visitor` ve
`has_open`. Her sayım bir saniye sonra durur; bitmeyen sayı çıkarılır ve `count_unavailable` `true` olur.

## 2. Kopyalar ve birleştirme

`GET /v1/contacts/duplicates` büyük olasılıkla aynı kişi olan çiftleri sayfa sayfa listeler (sayfada en çok 50). Bir
çiftin nedeni `same_name` (adlar küçük harfe çevrilip aksanlar ve fazla boşluklar silindikten sonra eşleşir, en az
3 karakter; tek sözcüklü bir ad ayrıca gmail.com gibi ücretsiz bir e-posta alanı olmayan, aynı alandan bir e-posta
adresi ister) ya da `same_external_id` (iki gelen kutusunda aynı harici kimlik ve eşleşen ad) olur. Yalnızca
okumadığınız kişisel posta kutularından bilinen kişiler dışarıda kalır. Arama iki saniyeden uzun sürerse sayfa
`incomplete: true` ile boş gelir.

`PUT /v1/contacts/duplicates/dismissals` ile `a` ve `b` kopya olmayan bir çifti gizler; sorgu parametresi olarak `a`
ve `b` ile `DELETE` geri getirir. Kişilerden biri silinince ya da birleştirilince reddetme de gider.

`POST /v1/contacts/{contactId}/merge` başka bir kişiyi bunun içine birleştirir (`contacts:write`). Yolda geçen kişi
kimliğini korur ve diğerinin e-posta adreslerini, harici kimliklerini, özniteliklerini (ikisinde de olan bir anahtarda
kendi değeri geçerlidir), adı ve dili yoksa onları ve her konuşmasını alır. Varsayılan olarak tuttuğunuz kişi kazanır;
`prefer` bunun yerine diğer kişinin değerini alacak şeyleri sıralar: `name`, `locale` veya `attributes.<key>`, her biri
yalnızca diğerinde bir değer varsa. Diğer kişi silinir; kimlik belirteçleri ve adreslerine gelen e-posta tutulan
kişiyi bulur. Bir liste aboneliği tek bir adrese aittir; bu yüzden aynı listede iki adresle bulunan biri iki aboneliği
de korur, her birinin kendi rıza geçmişiyle.

Kopya bulmak ve birleştirmek sahipler, yöneticiler ve gelen kutularıyla sınırlanmamış anahtarlar içindir. Birleştirme
[denetim günlüğünde](operations.md#denetim-günlüğü) `contact.merged` olarak yer alır ve kişinin zaman çizelgesi bunu gösterir.

Bir harici kimlik `verified` taşır: uygulamanızın imzaladığı bir kimlik belirteciyle ayarlandıysa `true`; `/v1`,
bir liste içe aktarması veya bunun kaydedilmesinden önceden geldiyse `false`. Doğrulanmamış bir kimliğe birinin
kim olduğunu kanıtlamak için güvenmeyin.

## 3. Zaman çizelgesi

`GET /v1/contacts/{contactId}/timeline` bir kişiyle olanları en yeni önce, sayfada en çok 50 öğe olarak gösterir.
Yuva'nın zaten tuttuğu verilerden okunur; mesaj metni ya da konu asla yoktur:

| Tür | Gerekli | Ne |
|---|---|---|
| `conversation_started`, `conversation_closed`, `rated` | `conversations:read` | Konuşmanın kimliği ve puan. |
| `visit` | `analytics:read` | [Rıza verilmiş bir analitik ziyaret](analytics-consent.md). |
| `subscribed`, `unsubscribed` | `lists:read` | Bir listenin rıza olayları. |
| `bounced` | | Kişinin bir adresi geri döndü veya şikâyet edildi. |
| `merged` | | Başka bir kişi bunun içine birleştirildi. |

Okuyamayacağınız tür çıkarılır; konuşmalar, ziyaretler ve listeler erişebildiğiniz gelen kutularınındır. `kinds`
(virgülle ayrılmış) yalnızca adını verdiklerinizi tutar.

## 4. Kayıtlı kişi görünümleri

[Kayıtlı görünümler](headless.md#kayıtlı-görünümler) ya konuşma ya da kişi filtreleri tutar. Oluştururken `object: "contact"`
verin: `filters` değerleri `GET /v1/contacts` filtreleridir (`q`, `kind`, `has_open`, `inbox_id`, `product_inbox_id`,
`sort` ve `attribute.<key>`) ve aynı biçimde denetlenir. `object` görünüm oluşturulurken ayarlanır ve asla değişmez;
`GET /v1/views` bir seferde tek bir `object` türünün görünümlerini listeler. Bir üye her tür için en çok 50 kişisel
görünüm, çalışma alanı 50 ve her ekip 50 görünüm tutar. Bir kişi görünümü yazmak `contacts:read` ister.

## 5. Kişi içe aktarma

Bir listesi olmayan kişi CSV dosyası yükleyin: kimse abone olmaz; bu yüzden rıza beyanı istenmez ve kaydedilmez.
[Abone içe aktarma](importing.md) gibi çalışır: aynı dosya kuralları ve sınırlar, çalışma alanı başına bir seferde
tek içe aktarma ve aynı adımlar. Sahipler, yöneticiler ve anahtarlar içe aktarabilir.

| Çağrı | Ne yapar |
|---|---|
| `POST /v1/contact-imports` | `file`'ı multipart olarak (ve isteğe bağlı JSON olarak `mapping`) yükler. `202`; içe aktarma `validating`, sonra `counts`, `columns` ve `preview` ile `ready` olur. `contacts:write` ister. |
| `GET /v1/contact-imports`, `GET /v1/contact-imports/{importId}` | İçe aktarmaları en yeni önce listeler veya birini okur (`contacts:read`). |
| `PATCH /v1/contact-imports/{importId}` | `ready` iken sütun eşlemesini değiştirir; dosya yeniden denetlenir. |
| `POST /v1/contact-imports/{importId}/start` | Başlatır. `email`'e eşlenmiş bir sütun ister (`422 email_column_required`). Aksi hâlde `409 not_ready` veya `409 import_running`. |
| `DELETE /v1/contact-imports/{importId}` | Durdurur ve dosyayı siler. Zaten oluşturduğu ya da doldurduğu kişiler kalır. |
| `GET /v1/contact-imports/{importId}/errors` | Reddedilen satırlar CSV olarak, bitişinden 7 gün sonrasına kadar. |

Satırlar e-posta adresine göre bulunur. Bir kişiye ait adres yalnızca o kişinin eksik adını, dilini ve özniteliklerini
doldurur (`existing`); geçerli başka her adres bir kişi oluşturur. Geçersiz, tekrarlanan ve rol adresleri ile posta
kabul etmeyen alanlar liste içe aktarmasındaki gibi reddedilir; bastırılmış ve çıkmış adresler reddedilmez, çünkü
hiçbir şey gönderilmez. `external_id` sütunu yok sayılır; harici kimlik bir gelen kutusuna aittir. Kişiler işlem başına
1.000 olarak yazılır; satır başına `contact.updated` olayı ya da webhook ve [tetiklenen e-posta](broadcasts.md#8-tetiklenen-e-postalar)
yoktur; ilerlemeyi görmek için içe aktarmayı sorgulayın.

## 6. Tek bir özniteliği değiştirme

`attributes` ile `PATCH /v1/contacts/{contactId}` özniteliklerin hepsini değiştirir. Bazılarını değiştirip kalanını,
kişiyi okuduğunuzdan beri uygulamanızın yazdıkları dahil, korumak için `set_attributes` gönderin (`contacts:write`):

```json
{"set_attributes": {"plan": "pro", "trial_ends": null}}
```

Her anahtar ayarlanır, `null` onu kaldırır, adını vermediğiniz anahtarlar kalır. Harf, rakam, `_`, `.` ve `-` içeren
(en çok 64 karakter) en fazla 50 anahtar verin. `attributes` değerini de göndermek, başka bir anahtar ya da toplamda
16 KiB'ı aşan öznitelikler `400 validation_failed` döner; bir [kişi özel alanına](custom-fields.md#3-kişiler) uymayan
değer, `field` ile `400 field_invalid` döner. Bu durumda hiçbir şey yazılmaz. Bir `contact.updated` olayı gönderilir ve
bir [tetiklenen e-postayla](broadcasts.md#8-tetiklenen-e-postalar) yeni eşleşen öznitelik, `skip_triggers: true`
vermediğiniz sürece onu başlatır.
