# Raporlar

Raporlar ekibinizin işini sayar: açılan, kapanan ve yeniden açılan konuşmalar, yanıtlar, ne kadar hızlı
yanıtladığınız ve çözdüğünüz, [SLA](sla.md) hedeflerini tutturup tutturmadığınız ve müşterilerin verdiği
puanlar. 13 aya kadar herhangi bir aralığı gün, hafta veya ay olarak isteyin; gelen kutusu, kanal, etiket,
ekip veya üyeye göre kırın ve CSV olarak indirin. Panelin Raporlar bölümündeki Eğilimler sekmesi bunun içindir; Genel bakış, Puanlar ve Ekip sekmeleri bugünü, son 7 günü ve son 30 günü gösterir. Aşağıda anlatılan API ve MCP sunucusu aynı rakamları kendi araçlarınıza verir.

## Eğilimler sekmesi

Raporlar › Eğilimler'i açın. Bir dönem seçin (12 aya kadar hazır aralıklar veya 13 aya kadar özel tarihler), gün, hafta veya ay seçin ve rakamları gelen kutusu, kanal, etiket, ekip veya üyeye göre kırın. Süzgeçler raporu tek bir gelen kutusuna, kanala, etikete, ekibe veya üyeye ya da tek bir köken'e daraltır. KPI kutuları her rakamı önceki dönemle karşılaştırarak gösterir, grafikler hacmi ve yanıt sürelerini gösterir, sıralanabilir bir tablo grupları listeler. "Verilerin güncel olduğu an" notu sayımların nereye kadar ulaştığını söyler. **CSV olarak dışa aktar** gördüğünüzü indirir.

## 1. Ne sayılır

| Rakam | Neyi sayar |
|---|---|
| `opened` | Dönemde başlayan konuşmalar. Spam hariçtir. |
| `closed` | Her kapatma; birden çok kez kapatılan konuşma da dahildir. |
| `reopened` | Kapalı durumdan başka bir duruma geçiş. |
| `replies` | Üyelerin gönderdiği yanıtlar; bir üyenin gönderdiği bot taslağı da dahildir. |
| `first_replies` | İlk üye yanıtı dönemde olan konuşmalar; medyan ve p90 süre saniye olarak (`first_reply_median_seconds`, `first_reply_p90_seconds`). |
| `resolutions` | Müşteriden gelen bir iletiyi izleyen kapatmalar; medyan ve p90 süre saniye olarak. Saat, önceki kapatmadan sonraki ilk müşteri iletisiyle başlar. |
| `sla` | Tutturulan ve kaçırılan hedefler: `first_reply`, `next_reply` ve `resolution`. |
| `ratings` | `good` ve `bad`; müşterinin puan verdiği güne sayılır. Geri bildirim hiçbir zaman puanlanmaz. |

[Yapay zekâ temsilcisinin](ai-agent.md) kendi raporu vardır (Raporlar › Yapay zekâ temsilcisi); yanıtları burada sayılmaz.

Botların, [otomasyon kurallarının](automation.md) ve otomatik yanıtların gönderdiği yanıtlar asla sayılmaz;
ne yanıt ne de ilk yanıt olarak. Çöp kutusundaki konuşmalar ve içe aktarılan geçmiş hariçtir. Ölçülecek bir
şey olmayan medyan veya p90 yanıtta yer almaz.

Medyan ve p90 gerçek değerin %2,5'i içindedir. Bugünün rakamları panelin özetiyle uyuşur.

## 2. Saat dilimleri ve dönemler

`from` ve `to`, `timezone` içindeki yerel günlerdir (`Europe/Istanbul` gibi bir IANA adı; varsayılan
`UTC`) ve `to` dahildir. Aralarında en fazla 13 ay olabilir. Bugünden sonraki günler boştur. Hafta,
`week_start` (`monday`, `sunday` veya `saturday`) vermezseniz Pazartesi'den Pazar'a sürer; haftalar saat diliminizdeki
takvim haftalarıdır, bu yüzden yaz saati değişen bir hafta bir saat uzun veya kısa olur. `from` ile kesilen bir hafta
veya ay orada başlar. Rapor, boş olanlar dahil her dönemi listeler.

## 3. Gruplama ve süzgeçler

`group_by`, her rakamı `inbox`, `channel`, `label`, `team`, `member` veya `sla_policy` olarak kırar. Her grubun
kendi toplamları ve serisi vardır. Ekibi, üyesi veya kanalı olmayan rakamlar `key`'siz bir gruba gider. Bir
konuşma her etiketinin altında sayılır; etiketi yoksa `label` gruplamasında hiç yer almaz.

İki anahtar verirseniz, örneğin `group_by=inbox,member`, her rakam ikisine göre kırılır. Her grupta birincisi için `key`,
ikincisi için `key2` olur; bir `key`'in grupları, yalnızca birinci anahtarla alınan raporda o `key`'in grubuna
toplanır. Bir rapor en çok 500 grup taşır: fazlası `400 too_many_groups` döner; bir süzgeçle ya da daha kısa bir
dönemle daraltın.

`sla_policy` grupları yalnızca `sla` rakamlarını taşır, sonucun olduğu andaki [politikaya](sla.md) göre, ve
metriklerde `sla` ister. Silinmiş bir politikanın sonuçları ve politikalar tutulmadan önce sayılıp sonra yeniden
kurulmamış sonuçlar (yükseltmede 31 günden eski olanlar) `key`'siz gruba gider.

Bir rakam, işi yapan üyeye aittir: yanıtın yazarı, kapatan veya yeniden açan, ilk yanıtı gönderen,
çözüm için kapatan. Açılan konuşmalar ve puanlar atanan kişiye, SLA sonuçları ise konuşmanın sonuç
anındaki atananına ve ekibine aittir.

`inbox_id`, `channel_kind` (`email`, `chat`, `app` veya `api`), `label_id`, `team_id` ve `member_id`
raporu her birinden birine daraltır. `metrics` raporu `opened`, `closed`, `reopened`, `replies`,
`first_reply`, `resolution`, `sla` ve `ratings` içinden bazılarıyla sınırlar; vermezseniz hepsini alırsınız.

Etiketler ve ekip, bir konuşmanın dönemi en son sayıldığında sahip olduklarıdır.

### Köken

`origin` rakamları bir konuşmanın nereden geldiğine göre ayırır. `outbound`, sizin gönderdiğiniz postalara
verilen yanıt olan konuşmadır: bir bültene ya da tetiklenen bir e-postaya gelen yanıt veya tasarlanmış
ulaşım e-postası. `support` diğer tüm konuşmalardır. `origin=support` yalnızca destek rakamlarını verir,
gönderdiğiniz postalara gelen yanıtlar olmadan; `origin=outbound` yalnızca bu yanıtları verir. `origin`
verilmezse ikisi de sayılır, eskisi gibi. Raporlar sayfasındaki **Köken** aynı seçimi sunar.

Bir konuşma, dönemi en son sayıldığında sahip olduğu kökenle sayılır. Kökenler tutulmadan önce sayılmış ve
sonra yeniden kurulmamış dönemlerde (yükseltme sırasında 31 günden eski olanlar) her konuşma `support`
sayılır.

### En yoğun saatler

`GET /v1/reports/hours`, kimin ne zaman çalışacağını planlamak için müşterilerin ne zaman yazdığını gösterir: haftanın
her günü ve yerel saati için bir tane olmak üzere 168 hücre; her birinde açılan konuşmalar ve o saatte yazanların ilk
yanıtı ne kadar beklediği. `from`, `to`, `timezone` ile `product_inbox_id` ve `origin` dahil yukarıdaki süzgeçleri
alır; `granularity`, `metrics`, `group_by` ve `week_start` almaz.

- Hücrelerdeki `opened`, aynı dönemin raporundaki `opened` değerine toplanır. Saatler geri alındığında iki kez gelen
  saat tek hücrede sayılır; ileri alındığında atlanan saat o gün boş kalır.
- `first_replies` ve `first_reply_median_seconds`, müşterinin ilk yazdığı saate sayılır. Rapor ise ilk yanıtı
  gönderildiği anda sayar, bu yüzden ikisi farklıdır: Pazar gecesi gelip Pazartesi sabahı yanıtlanan bir ileti burada
  Pazar hücresinde, orada Pazartesi rakamlarındadır.
- Daha sonraki bir gün gönderilen yanıtı gecelik sayım ekler; müşterinin yazmasından sonraki 31 güne kadar.

Panelde Raporlar › Destek bu hücreleri, sayfanın dönemi ve süzgeçleriyle, **Konuşmalar ne zaman geliyor** kartında
gösterir: çalışma alanınızın haftasının ilk gününden başlayarak her gün bir satır, her saat bir sütundur. Rengi daha
yoğun olan hücrenin değeri daha büyüktür; **Konuşmalar** ile ortanca bekleme süresi olan **İlk yanıt** arasında geçiş
yapın. Değerini okumak için bir hücrenin üzerine gelin, dokunun ya da ok tuşlarıyla gezinin. **CSV indir** aynı
hücreleri kaydeder.

### Hedefler

Hedef, bir rakam için konan ve ölçtüğü rakamın yanında gösterilen amaçtır. Çalışma alanının hedeflerini koyun, bir
gelen kutusuna da kendi hedeflerini verin: o gelen kutusunun raporlarında hedefi, aynı metrik için çalışma alanının
hedefinin yerine geçer. Altı metrik vardır, her birinin en çok bir hedefi olur.

| Metrik | Değer |
|---|---|
| `first_reply_median`, `first_reply_p90`, `resolution_median`, `resolution_p90` | Saniye. |
| `sla_met_share`, `good_rating_share` | Binde, 1–1000: `950`, %95 demektir. |

`GET /v1/report-targets` çalışma alanının ve görebildiğiniz gelen kutularının hedeflerini, çalışma alanınınkiler önce
olmak üzere listeler (`reports:read`). `PUT /v1/report-targets` tek bir kapsamın hedeflerini değiştirir: bir gelen
kutusu için `inbox_id` gönderin, çalışma alanı için çıkarın; `targets` `metric` ve `value` listesidir (en çok 6).
Çıkardığınız metrik hedefini kaybeder; kalan kimliğini korur. Yanıt tam listedir. Sahipler ve yöneticiler ile gelen
kutularıyla sınırlanmamış `workspace:manage` anahtarları yapabilir; ajanlar `403 forbidden` alır. Tekrarlanan bir
metrik, 1'den küçük bir değer veya 1000'i aşan bir oran `400 validation_failed`, başka bir çalışma alanının gelen
kutusu `404` döner. Bir rapor, istediği `inbox_id` veya `product_inbox_id` için geçerli hedefleri `targets` olarak
taşır.

## 4. Kim neyi görür

Rapor, çağıranın görebildiği gelen kutularını kapsar. Sahipler ve yöneticiler her gelen kutusunu görür,
temsilciler yalnızca kendilerinin veya ekiplerinin erişimi olan kutuları, gelen kutularıyla sınırlı bir
API anahtarı ise yalnızca onları. Çağıranın göremediği bir gelen kutusunu istemek `404` döner.

## 5. Rakamlar ne kadar güncel

Yuva sayıları çeyrek saat başına tutar; böylece yerel bir gün her saat diliminde kesindir. Bugün birkaç
dakikada bir yeniden sayılır, son 31 gün her gece yeniden sayılır ve bu, etiket ve ekip değişikliklerini
yakalar. Son sayımdan yeni olan her şey canlı eklenir, yani bugünün toplamları günceldir. Yeni
yükseltilmiş bir sunucuda geçmiş arka planda sayılır: yanıttaki `built_until` sayımların nereye kadar
ulaştığını söyler ve sonraki dönemler yetişene kadar boştur. [En yoğun saatler](#en-yoğun-saatler) bulunmayan bir
sürümden yükseltince, bunların ilk yanıtları hâlâ duran konuşmalardan arka planda, en yeni günlerden başlayarak
doldurulur; konuşmaları silinmiş dönemler `opened` değerini korur ama ilk yanıt göstermez.

Sayımlar yalnızca sayı ve kimlik tutar: ileti metni, müşteri adı veya adresi yok. Çalışma alanıyla birlikte
silinirler. [Veri saklama](operations.md#veri-saklama) onları silmez: konuşmaları saklama süresiyle silinen
dönemler sayılarını korur.

## 6. API

Bir [API anahtarı](headless.md#yetkiler) veya `reports:read` yetkisi olan bir OAuth bağlantısı kullanın.
Her üye bu yetkiyi taşıyabilir; yetki adı verilmeden yapılan anahtarlarda vardır, eski anahtarlarda yoktur.

```sh
curl -G https://support.example.com/v1/reports \
  -H "Authorization: Bearer $YUVA_API_KEY" \
  -d from=2026-09-01 -d to=2026-09-30 -d timezone=Europe/Istanbul \
  -d granularity=week -d group_by=inbox -d metrics=opened,closed,first_reply
```

Yanıtta `totals`, her dönem için bir girişi olan `series` ve `group_by` ile her biri kendi `totals` ve
`series`'ine sahip `groups`, ayrıca `built_until` bulunur. Gelen kutuları, etiketler, ekipler ve üyeler
kimlik olarak görünür; adlarını kendi uç noktalarından okuyun.

`GET /v1/reports/export` aynı parametreleri alır ve bir CSV dosyası döner: bir başlık satırı, sonra her
dönem için bir satır; `group_by` ile her grup ve dönem için bir satır. Sütunlar `period` (dönemin ilk
günü), `group_by` ile ayrıca `group_id` ve `group_name` (ikinci anahtarla ayrıca `group2_id` ve `group2_name`), sonra `opened`, `closed`, `reopened`, `replies`,
`first_replies`, `first_reply_median_seconds`, `first_reply_p90_seconds`, `resolutions`,
`resolution_median_seconds`, `resolution_p90_seconds`, `sla_first_reply_met`, `sla_first_reply_breached`,
`sla_next_reply_met`, `sla_next_reply_breached`, `sla_resolution_met`, `sla_resolution_breached`,
`ratings_good` ve `ratings_bad`; seçtiğiniz metriklerle sınırlıdır. Ölçülecek bir şey olmayan süre boş
hücredir. `=`, `+`, `-`, `@`, sekme veya satır başı ile başlayan hücrelerin başına `'` eklenir; böylece
bir hesap tablosu onları çalıştırmaz.

`GET /v1/reports/hours`, `opened` ve `cells` ile yanıt verir; her hücrede `weekday` (1 Pazartesi, 7 Pazar), `hour`
(0–23), `opened`, `first_replies` ve `first_reply_median_seconds` vardır; sonuncusu kimse yanıt almadıysa yer almaz.
`GET /v1/reports/hours/export` aynı hücreleri CSV olarak verir: `weekday` (`monday`–`sunday`), `hour`, `opened`,
`first_replies` ve `first_reply_median_seconds` sütunlarıyla 168 satır.

| Parametre | |
|---|---|
| `from`, `to` | Zorunlu. İlk ve son yerel gün. |
| `timezone` | IANA adı; varsayılan `UTC`. |
| `granularity` | `day` (varsayılan), `week` veya `month`. |
| `metrics` | Tekrarlayın veya virgülle ayırın; varsayılan hepsi. |
| `group_by` | `inbox`, `channel`, `label`, `team`, `member` ve `sla_policy` içinden bir veya iki tanesi, virgülle ayrılmış. |
| `week_start` | `granularity=week` ile `monday` (varsayılan), `sunday` veya `saturday`. |
| `inbox_id`, `channel_kind`, `label_id`, `team_id`, `member_id` | Süzgeçler. |
| `origin` | `support` veya `outbound`; verilmezse ikisi de. Bkz. [Köken](#köken). |

## 7. Özet e-postası

Her üye rakamları e-postayla alabilir: Ayarlar › Bildirimler haftalık veya aylık bir özet sunar. Haftalık özet haftanın ilk günü
(son 7 tamamlanmış gün; çalışma alanının `week_start` değeri, varsayılan Pazartesi), aylık özet ayın 1'inde (geçen ay) kendi [saat diliminizde](account.md#saat-dilimi-ve-durum)
08:00'de, yoksa çalışma alanının [saat diliminde](operations.md#çalışma-alanı-ayarları), ikisi de yoksa UTC'de gelir; dönem başına bir kez. İçinde toplamlar (açılan, kapanan, yanıtlar, medyan ilk yanıt
ve çözüm, karşılanan SLA), her rakam hedefine karşı, gelen kutusu başına bir satır ve panele bağlantılar vardır;
konuşmalardan hiçbir şey yoktur. Gönderildiği anda görebildiğiniz gelen kutularını kapsar; daraltmak için bazılarını
(en çok 100) seçin.

| Çağrı | Ne yapar |
|---|---|
| `GET /v1/me/report-subscription` | Seçiminiz: `cadence` (`none`, `weekly` veya `monthly`), `inbox_ids` (görebildiğiniz her gelen kutusu için boş) ve `last_sent_at`. |
| `PUT /v1/me/report-subscription` | `cadence` ve isteğe bağlı `inbox_ids` ayarlar; göremediğiniz bir gelen kutusu `404` döner. `none` e-postayı durdurur. İlk e-posta bir sonraki tam dönem hakkındadır. |
| `POST /v1/me/report-subscription/send` | Özeti şimdi, nasıl görüneceğini göstermek için size gönderir. `202`; saatte 5, sonra `429`. |

Bunlar oturum açmış bir üye ister: anahtarlar ve OAuth bağlantıları `403 member_session_required` alır.

## 8. Ana sayfa

`GET /v1/home` panelin Ana sayfasını tek istekte verir; oturum açmış bir üye için ve yalnızca görebildiği şeyleri:
gelen kutusu başına açık, atanmamış ve bekleyen konuşmalar ve bunlardan kaçının SLA son zamanını geçtiği, dönemde
kapanan konuşmalar ve bunlardan kaçını sizin kapattığınız, önceki dönemle karşılaştırılmış karşılanan ve kaçırılan
SLA hedefleri ve açık yükü olan ürün başına bir giriş. `days` 7, 14 veya 30'dur; `inbox_id` veya `product_inbox_id`
daraltır. O kapsamın `targets` değerlerini de taşır.

## 9. MCP

`reports:read` yetkisiyle bir [asistan](mcp.md) `get_report` aracını çağırabilir; araç aynı parametreleri
alır (`from` ve `to` `YYYY-MM-DD` olarak) ve aynı rakamlarla yanıt verir. `group_by` bir veya virgülle ayrılmış iki anahtar alır, `week_start` de vardır; yanıtta `key2`, `week_start` ve `targets` bulunur. Örneğin sorun: "Geçen ay gelen
kutusu bazında ne kadar hızlı yanıtladık ve en çok kim kapattı?"

`get_busiest_hours`, `GET /v1/reports/hours` hücreleriyle yanıt verir ve `get_report` ile aynı süzgeçleri alır:
"Haftanın en yoğun saatleri hangileri ve insanlar en uzun ne zaman bekliyor?"
