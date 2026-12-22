# Kişiler

Kişi; size yazan, sohbet eden ya da uygulamanız veya bir dosya aracılığıyla eklenen birisidir. Panelin Kişiler bölümü
onları listeler ve yaptığı her şey `/v1/contacts` altında API'ye açıktır. Bu rehber kişileri bulmayı, kopyaları ve
birleştirmeyi, bir kişinin zaman çizelgesini, kayıtlı kişi görünümlerini, bir CSV dosyasından kişi içe aktarmayı
ve kişileri CSV olarak dışa aktarmayı anlatır. Müşteri mesajları ve notlar [Headless](headless.md) içinde, listeler ve rıza [Posta listeleri](lists.md)
içinde anlatılır.

## 1. Kişileri bulma

`GET /v1/contacts` kişileri en yeni önce ya da `sort=last_seen` ile en son etkin olan önce listeler. `q` adlarda,
e-posta adreslerinde ve harici kimliklerde arar; `kind` `known` (bir e-posta adresi ya da harici kimlik) veya
`visitor` (hiçbiri); `has_open` görebildiğiniz açık bir konuşması olan ya da olmayan kişileri tutar; `inbox_id` ve
`product_inbox_id` bir gelen kutusunun ya da ürünün kişilerini tutar; `blocked` engellenen kişileri (`true`) ya da
diğerlerini (`false`) tutar; `undeliverable`, geri döndüğü, şikâyet edildiği ya da elle bastırıldığı için posta
gönderilmemesi gereken bir adresi olan ya da olmayan kişileri tutar. `contacts:read` ister. `lists:read` ile her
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

Panelde Kişiler sayfasındaki **Filtre** planı ve ülkeyi, her kişi özel alanını ve açık konuşma, engellenen ve teslim
edilemeyen onay kutularını sunar. `select` alanı seçeneklerini, onay kutusu Evet ve Hayır'ı sunar (Hayır, değeri Hayır
olanları bulur, değeri olmayanları değil); diğer alanlar tam değeri alır, uygulamak için Enter'a basın. API'nin
reddettiği bir değerde API'nin iletisi girişin altında görünür. **Bu filtreyi kaydet** hepsini bir görünümde saklar.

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
`blocked`, `undeliverable`, `sort` ve `attribute.<key>`) ve aynı biçimde denetlenir. `object` görünüm oluşturulurken ayarlanır ve asla değişmez;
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

## 7. Kişileri dışa aktarma

`GET /v1/contacts/export` eşleşen her kişiyi tek bir CSV dosyası, `contacts-YYYY-MM-DD.csv`, olarak en yeni önce
indirir. `GET /v1/contacts` filtrelerini (`q`, `kind`, `has_open`, `inbox_id`, `product_inbox_id`, `blocked`,
`undeliverable` ve `attribute.<key>`) ve yalnızca adını verdiğiniz kişiler için en çok 100 kez tekrarlanan `id`
parametresini alır. `sort`, `cursor` ve `limit` yoktur.

```bash
curl -OJ -H "Authorization: Bearer $YUVA_API_KEY" \
  "https://yuva.example.com/v1/contacts/export?kind=known&attribute.plan=pro"
```

| Sütun | İçeriği |
|---|---|
| `id`, `name`, `locale`, `blocked` | Kişi. |
| `emails` | Adresler, boşlukla ayrılmış. |
| `external_ids` | `<gelen kutusu adı>:<harici kimlik>`, `; ` ile ayrılmış. |
| `inboxes` | Kişinin gelen kutularının adları, `; ` ile ayrılmış. |
| `created_at`, `last_seen_at` | UTC olarak RFC 3339; kişi hiç etkin olmadıysa `last_seen_at` boştur. |
| `conversations`, `open_conversations` | Sayılar, spam hariç. |
| `lists` | Kişinin bulunduğu listelerin adları. Yalnızca `lists:read` ile. |
| `field_<key>` | Her [kişi özel alanı](custom-fields.md#3-kişiler) için bir sütun, alan sırasıyla. |
| `attr_<key>` | Dışa aktarılan kişilerdeki diğer her öznitelik için bir sütun, sıralı, en çok 200. |
| `other_attributes` | Kendi sütunu olmayan öznitelikler, JSON nesnesi olarak. |

Gelen kutuları, harici kimlikler, listeler ve sayılar yalnızca görebildiğiniz gelen kutularını kapsar. `=`, `+`, `-`,
`@`, sekme ya da satır başı ile başlayan bir hücrenin başına `'` eklenir; böylece hesap tablosu onu formül olarak
çalıştırmaz. Sunucu sonraki bir sayfayı okuyamazsa bağlantı kesilir: indirmenin tamamlandığını
kontrol edin, yarım kalan dosyayı atın.

Sahipler, yöneticiler ve gelen kutularıyla sınırlanmamış anahtarlar dışa aktarabilir (`contacts:read`); diğerleri
`403 forbidden` alır. Tamamlanan her dışa aktarma [denetim günlüğünde](operations.md#denetim-günlüğü)
`contacts.exported` olarak, kişi sayısı ve kullanılan filtrelerin adlarıyla yer alır, değerleriyle asla. Asistanlar
[MCP](mcp.md) üzerinden kişileri dışa aktaramaz.

Panelde sahipler ve yöneticiler Kişiler sayfasında **Tüm eşleşenleri dışa aktar** düğmesine basarak geçerli sekmenin,
aramanın ve filtrelerin tuttuğu herkesi, gösterilen satırların ötesindekiler dahil, dışa aktarır. Yalnızca bazılarını
aktarmak için en çok 100 kişi seçip **Dışa aktar** düğmesine basın.
