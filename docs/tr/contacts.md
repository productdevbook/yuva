# Kişiler

Kişi; size yazan, sohbet eden ya da uygulamanız veya bir dosya aracılığıyla eklenen birisidir. Panelin Kişiler bölümü
onları listeler ve yaptığı her şey `/v1/contacts` altında API'ye açıktır. Bu rehber kişileri bulmayı, kopyaları ve
birleştirmeyi, bir kişinin zaman çizelgesini, kayıtlı kişi görünümlerini, bir CSV dosyasından kişi içe aktarmayı,
kişileri CSV olarak dışa aktarmayı, bir kişi hakkında tutulan her şeyi dışa aktarmayı ve etiketleri anlatır. Müşteri mesajları ve notlar [Headless](headless.md) içinde, listeler ve rıza [Posta listeleri](lists.md)
içinde anlatılır.

## 1. Kişileri bulma

`GET /v1/contacts` kişileri en yeni önce ya da `sort=last_seen` ile en son etkin olan önce listeler. `q` adlarda,
e-posta adreslerinde ve harici kimliklerde arar; `kind` `known` (bir e-posta adresi ya da harici kimlik) veya
`visitor` (hiçbiri); `has_open` görebildiğiniz açık bir konuşması olan ya da olmayan kişileri tutar; `inbox_id` ve
`product_inbox_id` bir gelen kutusunun ya da ürünün kişilerini tutar; `blocked` engellenen kişileri (`true`) ya da
diğerlerini (`false`) tutar; `undeliverable`, geri döndüğü, şikâyet edildiği ya da elle bastırıldığı için posta
gönderilmemesi gereken bir adresi olan ya da olmayan kişileri tutar; `tag_id` bir [etiketi](#9-etiketler) taşıyan
kişileri, en çok 10 kez tekrarlandığında hepsini birden taşıyanları tutar. `contacts:read` ister. `lists:read` ile her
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
kendi değeri geçerlidir), etiketlerini, adı ve dili yoksa onları ve her konuşmasını alır. Varsayılan olarak tuttuğunuz kişi kazanır;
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
`blocked`, `undeliverable`, `tag_id` (birkaçı virgülle ayrılır), `sort` ve `attribute.<key>`) ve aynı biçimde denetlenir. `object` görünüm oluşturulurken ayarlanır ve asla değişmez;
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

`tags` sütunu, burada ve [abone içe aktarırken](importing.md), `;` ile ayrılmış [etiket](#9-etiketler) adları taşır,
örneğin `vip; partner`. Büyük küçük harf fark etmez. Yeni ve var olan kişiler bu etiketleri alır, kendi etiketleri de kalır;
boş bir hücre hiçbir etiketi kaldırmaz. Yalnızca var olan etiketler eklenir: hiçbir etikete ait olmayan bir ad yok sayılır
ve `counts.unknown_tags` bunların kaç farklı ad olduğunu söyler. Eksik etiketleri içe aktarmayı başlatmadan önce
oluşturursanız onlar da eklenir. Bir kişide en çok 20 etiket olur; bu sayıya ulaşınca satırdaki diğer etiketler dışarıda
kalır. İçe aktaran anahtarın erişmediği gelen kutularındaki var olan bir kişi, doğrudan etiketlerken olduğu gibi etiket almaz:
`counts.not_tagged` bu satırları sayar ve reddedilen satırların dosyası onları `not_tagged` olarak listeler. `mapping` içinde sütunun `field` değeri `tags` olur.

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
`undeliverable`, `tag_id` ve `attribute.<key>`) ve yalnızca adını verdiğiniz kişiler için en çok 100 kez tekrarlanan `id`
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
| `tags` | Kişinin etiketlerinin adları, `; ` ile ayrılmış. |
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

## 8. Bir kişinin verilerini dışa aktarma

Biri hakkında tuttuklarınızın bir kopyasını isterse bunun bir arşivini oluşturun. Sunucu arka planda bir ZIP yazar:

```bash
curl -X POST -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"include_internal_notes": false, "include_attachments": true}' \
  "https://yuva.example.com/v1/contacts/$CONTACT_ID/data-exports"
```

Yanıt `202` ile dışa aktarmanın `id` ve `status` değeridir: `queued`, `running`, `done` ya da `failed`. `done` olana
kadar `GET /v1/contacts/{contactId}/data-exports/{exportId}` okuyun, sonra `download_url` adresinden indirin. `failed`
görünce de durun: artık değişmez, nedenini `error` söyler (`too_large` ya da `internal`), yenisini oluşturun.
`GET /v1/contacts/{contactId}/data-exports` son 20 tanesini listeler; birine `DELETE` onu dosyasıyla siler.

| Dosya | İçeriği |
|---|---|
| `manifest.json` | Ne zaman oluşturulduğu, seçenekler, her şeyden kaç tane olduğu, nelerin neden dışarıda bırakıldığı. |
| `contact.json` | Ad (ziyaretçinin yazdığı hâliyle de), adresler, harici kimlikler, öznitelikler, etiketler, dil, cihaz, engelli olup olmadığı. |
| `conversations/<id>.json` | Spam ve çöp dahil her konuşma için bir dosya: konu, gelen kutusu, durum, zamanlar, puan, geri bildirim, özel alanlar, başladığı ve en son bulunulan sayfa ve mesajlar. |
| `attachments/<mesaj id>/<ad>` | O mesajların dosyaları; `include_attachments` `false` ise yoktur. |
| `participations.json` | Bu kişinin başkalarının konuşmalarında yazdığı mesajlar. |
| `subscriptions.json`, `consent.json`, `suppressions.json` | Posta listeleri, rıza kaydı ve posta gönderilmeyen adresler. |
| `mailings.json` | Bültenler ve tetiklenen e-postalar: gönderildi, tıklandı, yanıtlandı, abonelikten çıkıldı. |
| `discussions.json`, `visits.json`, `devices.json` | Gönderiler ve oylar, kimliği belli Analytics ziyaretleri, tarihleriyle uygulamalar ve sohbet oturumları. |
| `notes.json` | Kişi notları ve konuşma notları. Yalnızca `include_internal_notes` ile. |

Arşivde olmayanlar: başkalarının ve üyelerin adres alanları, başkalarına yapılan iletmeler, ham e-postalar, taslaklar,
bildirim ve oturum belirteçleri ve bir üyenin kişisel posta kutusundaki konuşmalar; manifest bu konuşmaları ve iletmeleri
sayar. Mesaj metni yazıldığı gibi kopyalanır; bir mesajın içinde alıntılanan adres ya da ad kalır: teslim etmeden önce
arşivi okuyun.

Dışa aktarma 7 gün tutulur, sonra dosyasıyla silinir. Kişi silinirse ya da başka bir kişinin içine birleştirilirse (kalan kişinin dışa aktarmaları durur), mesajlarından
birinin içeriği kaldırılırsa, konuşmalarından birinde yazmış başka bir kişi silinirse ya da konuşmalarından biri kalıcı
olarak silinirse daha erken gider; o zaman yenisini oluşturun. Bir
çalışma alanı aynı anda üç tane çalıştırır: dördüncüsü `Retry-After` ile `429 rate_limited` alır. Bitmeden indirmek
`409 export_not_ready` verir. 2 GiB'ı aşan arşiv `error` `too_large` ile başarısız olur; ekler olmadan yeniden dışa aktarın.

Bunu sahipler, yöneticiler ve gelen kutularıyla sınırlanmamış anahtarlar, `contacts:read` ve `conversations:read` ile
yapabilir; temsilciler `403 forbidden` alır. [Denetim günlüğü](operations.md#denetim-günlüğü)
`contact.data_export_created` ve her indirme için `contact.data_downloaded` kaydeder. Asistanlar bunu [MCP](mcp.md)
üzerinden yapamaz.

Panelde sahipler ve yöneticiler kişiyi açıp **Diğer işlemler** altında **Verileri dışa aktar** seçeneğini, ardından
**Dahili notları dahil et** ve **Ekleri dahil et** kutularını seçer. Dosya hazırlanırken pencereyi kapatabilirsiniz;
dosyayı indirmek, ne zaman silineceğini görmek ya da silmek için yeniden açın. Dosyalar çok büyükse orada **Ekler
olmadan dışa aktar** düğmesine basın.

## 9. Etiketler

Etiketler kişileri anlatır, örneğin `vip` ya da `partner`. Bütün çalışma alanına aittirler ve tek bir konuşmayı anlatan
konuşma etiketlerinden (`/v1/labels`) ayrıdırlar. Kişiler onları asla görmez.

| Çağrı | Ne yapar |
|---|---|
| `GET /v1/contact-tags` | Bütün etiketler ada göre: `id`, `name`, `color`, `created_at` (`contacts:read`). |
| `POST /v1/contact-tags` | `name` (en çok 64 karakter) ve isteğe bağlı `color` (`#rrggbb`) ile bir etiket oluşturur. |
| `PATCH /v1/contact-tags/{tagId}` | Adını ya da rengini değiştirir. Kişilerde ve görünümlerde kalır. |
| `DELETE /v1/contact-tags/{tagId}` | Siler; her kişiden ve her kayıtlı görünümden çıkarır. |

Etiket oluşturmak, değiştirmek ve silmek sahipler, yöneticiler ve `contacts:write` yetkili anahtarlar içindir;
temsilciler `403 forbidden` alır. Adlar büyük küçük harfe bakılmaksızın benzersizdir (`409 tag_taken`) ve bir çalışma
alanında en çok 200 etiket olur (`409 limit_reached`). [Denetim günlüğü](operations.md#denetim-günlüğü)
`contact_tag.created` ve `contact_tag.deleted` kayıtlarını adıyla tutar.

Panelde sahipler ve yöneticiler etiketleri **Ayarlar › Kişi etiketleri** altında yönetir. Etiketler kişinin sayfasında ve
konuşmalarının yanında görünür; orada `$` seçiciyi açar. Kişiler sayfasında **Filtre** seçtiğiniz etiketlerin hepsini
taşıyanları bulur, kişiler seçiliyken **Etiket ekle** ve **Etiket çıkar** onları birlikte değiştirir.

Her kişi, [webhook'larda](webhooks.md) da, `tag_ids` taşır. Bir kişiyi değiştirebilen herkes, temsilciler dahil, onu
etiketleyebilir. `POST /v1/contacts` ve `PATCH /v1/contacts/{contactId}` içindeki `tag_ids` kişinin etiketlerinin yerine
geçer, en çok 20. 1 ile 100 arası kişide etiket ekleyip çıkarmak ve diğer etiketlerini korumak için:

```bash
curl -X POST -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"contact_ids": ["'$CONTACT_ID'"], "add": ["'$TAG_ID'"], "remove": []}' \
  "https://yuva.example.com/v1/contacts/tags"
```

Yanıtta kaç kişinin değiştiğini veren `changed` ve `contact_id`, `code` ile `detail` listesi olan `failed` bulunur:
görmediğiniz bir kişi için `not_found`, 20 etiketi aşacak bir kişi için `limit_reached`. Diğerleri yazılır. Var olmayan
bir etiketi ya da aynı etiketi hem `add` hem `remove` içinde vermek `400 validation_failed` döner ve hiçbir şeyi değiştirmez.

[Otomasyon kuralları](automation.md#4-eylemler) ve [içe aktarmalar](#5-kişi-içe-aktarma) da kişileri etiketleyebilir. Silinmiş
bir etiketi anan kural değiştirilmez ve çalıştırmaları başarısız olur.

Etiketleri değişen her kişi, içe aktarma dışında, `contact.updated` gönderir; bir etiketi silmek göndermez. İki kişiyi birleştirmek, 20'yi aşsa
da ikisinin etiketlerini korur. Asistanlar [MCP](mcp.md) üzerinden `list_contact_tags` ve `tag_contacts` kullanır.
