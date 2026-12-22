# Yapay zekâ temsilcisi

Yapay zekâ temsilcisi, müşterilerin sorularını yardım merkezinizden ve kendi metinlerinizden yanıtlar ya da ekibinizin
göndereceği taslaklar yazar. Kendi API anahtarınızla Claude ya da OpenAI üzerinde çalışır: Yuva model sağlamaz,
sağlayıcının ücretini siz ödersiniz.

Yeni bir özelliktir ve yanıtlarının kalitesi henüz gerçek modellerle test edilmedi. Taslaklarla başlayın.

## 1. Claude ya da OpenAI bağlayın

Panelde oturum açmış bir sahip ya da yönetici:

1. [Claude](https://platform.claude.com/settings/keys) ya da [OpenAI](https://platform.openai.com/api-keys) üzerinde
   normal bir API anahtarı oluşturur. Yönetici (admin) anahtarları reddedilir.
2. Ayarlar › Yapay zekâ temsilcisi sayfasını açar, sağlayıcıyı seçer, anahtarı yapıştırır ve Bağla'ya basar. Claude'da
   tüm kuruluşa ait bir anahtar ayrıca çalışma alanı kimliğini ister. OpenAI'de bölge seçilebilir (Dünya geneli,
   Amerika Birleşik Devletleri, Avrupa Birliği; son ikisi %10 daha pahalıdır ve o bölge için açılmış bir projenin
   anahtarını gerektirir).
3. Aylık bütçeyi belirler (başlangıçta 10 ABD doları).

Anahtar önce denenir, şifrelenerek saklanır ve bir daha gösterilmez. Bir çalışma alanının tek bağlantısı olur.
"Bağlantıyı dene" anahtarı yeniden kontrol eder; "Anahtarı kaldır" anahtarı ve bütçeyi siler, tüm kanalları kapatır ve
süren konuşmaları ekibe devreder. Temsilcilerin ayarları ve metinleri kalır.

## 2. Öğretin

Her destek gelen kutusunun kendi temsilcisi vardır ve yalnızca o gelen kutusunun bilgisiyle yanıt verir. Ayarlar › Yapay
zekâ temsilcisi › gelen kutusu altında kurulur. Ayarlar'ın yanında üç sekme daha vardır: Bilgi, Deneyin ve Kayıtlı
sorular.

| Kaynak | Müşterilere söylenebilir mi |
|---|---|
| Yayındaki [yardım merkezi](help-center.md) makaleleri, tüm diller | Evet |
| Yayındaki ekip içi makaleler | Yalnızca makalede "Müşterilere söyle" seçilirse; yoksa yalnızca taslaklarda |
| Yazdığınız metinler (en az 3 karakterlik başlık, en çok 100.000 karakter) | Her biri için siz seçersiniz |
| Dosyalar: PDF, Word (.docx), Markdown, düz metin, HTML | Her biri için siz seçersiniz |

Her makalede bir "Yapay zekâ temsilcisi" seçimi vardır: Kullan, Kullanma ya da ekip içi makalede Müşterilere söyle. Metin
ya da dosya eklerken "Müşterilere söylenebilir" veya "Yalnızca ekip" seçilir; ikincisi yalnızca taslaklarda kullanılır.
Müşterilere söylenebilecek bir şeye gizli bilgi yazmayın: temsilci bunu tekrarlayabilir. Yayımlanmamış makaleler,
notlar, diğer konuşmalar, hazır yanıtlar, kişiler ve web siteleri hiçbir zaman kullanılmaz.

Dosyalar en çok 10 MiB, 100 PDF sayfası ve 400.000 karakterdir. Korumalı, boş ve okunamayan dosyalar reddedilir.
Hesap tabloları, slaytlar ve görseller desteklenmez. Dosyanın kendisi müşterilere gönderilmez.

**PDF'leri** sağlayıcınız okur ve bu ücretlidir: panel beklenen maliyeti gösterir ve onayınızı bekler. Bir model bir
fiyatı ya da tarihi yanlış okuyabilir; bu yüzden müşterilere söylenebilecek bir PDF, bir sahip ya da yönetici metni
aslıyla karşılaştırıp "Metin doğru"ya basana kadar yalnızca taslaklarda kullanılır. Okunamayan dosya nedenini gösterir
ve yeniden denenebilir.

**Deneyin**, bir soruyu ya da gerçek bir konuşmayı hiçbir şey göndermeden ve saklamadan yanıtlar (maliyeti bütçeden
düşer). **Kayıtlı sorular** beklediğiniz sonucu saklar; gelen kutusu başına en çok 200. Bir değişiklikten sonra yeniden
çalıştırıp neyin farklı çıktığını görün.

## 3. Ne yapacağını seçin

Temsilcinin Kanallar kartında her sohbet, uygulama ve e-posta kanalının, biri çalışma saatleri, biri kapalıyken için
bir modu vardır.

| Mod | Etkisi |
|---|---|
| Kapalı | Hiçbir şey yazılmaz ve sağlayıcıya hiçbir şey gitmez. |
| Taslaklar | Yanıt bekleyen her müşteri mesajına bir taslak yazılır. Bir üye gönderir, düzenler ya da siler; müşteriler temsilciden hiçbir şey görmez. |
| Otomatik | Temsilci kendisi yanıtlar; emin olmadığında ya da müşteri bir kişiyle görüşmek istediğinde ekibe devreder. |

API kanallarında da taslaklar ve otomatik kullanılabilir: `PUT /v1/channels/{channelId}/ai`. Posta gelen kutularının
ve kişisel posta kutularının temsilcisi yoktur. Otomatiği açmak için çalışan bir anahtar ve müşterilere söylenebilecek
en az bir metin gerekir. Yanıt kutusundaki [Yapay zekâ ile taslak](#taslaklar) her modda çalışır.

### Diller

Henüz hiçbir dil hiçbir modelle testi geçmedi. Bu yüzden Otomatikte temsilci taslak yazar ve her konuşmayı ekibe
devreder; ta ki onu açan iletişim kutusunda "Diğer dillerde de yanıt ver" işaretlenene kadar. O zaman müşterinin
dilinde yanıtlar ve bunu test etmedik.

### Ne zaman ve ne yazar

Otomatikte temsilci, kimse atanmamışken ve konuşma son kapatıldığından beri ekipten kimse yanıt vermemişken yeni bir
müşteriyi yanıtlar. İlk yanıt "Ben {gelen kutusu} için yanıt veren yapay zekâ temsilcisiyim. İstediğiniz zaman bir
kişiyle görüşmek isteyebilirsiniz." cümlesiyle başlar. Müşteriler seçtiğiniz adı "Yapay zekâ" etiketiyle görür. En çok
3 herkese açık makale kart olarak gelir. Temsilci yanıt verirken kimseye bildirim gitmez ve atama yapılmaz; her
yanıttan sonra konuşma `pending` olur. Konuşmayı hiçbir zaman kapatmaz.

Spam, engellenmiş kişiler, çöp kutusu, içe aktarılan geçmiş, geri bildirim, otomatik postalar, iletilen postalar, metni
olmayan mesajlar ve onay istiyorsanız onay vermemiş müşteriler için sessiz kalır.

### E-posta

Otomatik, bir postayı yalnızca aşağıdakilerin tümü doğruysa yanıtlar; yoksa taslak olur:

- gönderen DMARC'tan geçmiş ve postayı bir liste ya da otomatik sistem değil, bir kişi yazmış
- yalnızca bu kanala gelmiş; başka alıcı ve farklı bir Reply-To yok
- gönderen kişinin kendisi ve konuşmada başka kimse yok
- bir kural yanıtlamamış ve son kapatmadan beri ekipten ya da bir API anahtarından kimse yazmamış

Bir kişiye saatte en fazla bir otomatik yanıt ya da kural yanıtı, bir konuşmada en fazla 3 yanıt gider. Her postanın
sonunda "Bir yapay zekâ temsilcisi tarafından yazıldı. Bir kişiyle görüşmek istediğinizi yanıtlayın, ekip size cevap
verecek." yazar. Kanalın otomatik karşılama mesajı bekler ve yalnızca temsilci postayı yanıtsız bırakırsa gönderilir.
Yalnızca selam ya da teşekkür içeren posta yapay zekâ metni almaz, ekibe bildirim gider.

## Taslaklar

Yanıt kutusundaki "Yapay zekâ ile taslak", müşterinin son mesajına bir yanıt yazar. Taslak kaynaklarını gösterir ve
ekip içi içeriği işaretler. Gönderdiğinizde mesaj sizindir: yapay zekâ olarak değil, sizin adınızla gider. Anahtarlar ve
asistanlar, [Botlar gönderebilir](headless.md#botlar-gönderebilir) açık değilse yapay zekâ taslağı gönderemez. Daha yeni
bir müşteri mesajı düzenlenmemiş taslağın yerini alır; bir kaynak geri çekilirse taslak silinir.

## Devir ve Devral

Temsilci konuşmayı şu durumlarda devreder: müşteri bir kişiyle görüşmek istediğinde (yazarak ya da "Bir kişiyle görüş"
ile), bilgi yanıtlamadığında, soru bir hesap ya da işlem gerektirdiğinde, talimatlarınız öyle dediğinde, emin
olmadığında, dilde yanıt vermiyorsa, metinsiz bir dosyada, bir sınırda, sağlayıcı hatasında, bütçe bittiğinde ya da
kapatıldığında.

Müşteri "Bunu ekibe ilettim. Buradan bir kişi yanıt verecek." metnini okur (dil başına kendi metninizi yazabilirsiniz),
ekibe bildirim gider, [atama](assignment.md) bir üye seçer ve temsilci iç bir özet yazar. Konuşma kapatılana kadar
devre dışı kalır.

Bir üye temsilciyi istediği an "Devral" ile ya da yanıt yazarak durdurur. Gelen kutusunda "Yapay zekâ temsilcisi"
görünümü yanıtlamakta olduğu konuşmaları listeler. Yapay zekâ mesajındaki "Neden bu yanıt" kaynakları, modeli ve
maliyeti gösterir ve yanlış olarak işaretlemenizi sağlar.

## Gizlilik ve onay

Kendi hesabınızla sağlayıcıya gidenler:

- temsilcinin ilgilendiği konuşmanın son mesajları (en çok 12)
- talimatlarınız, gelen kutusunun adı ve açıklaması, yanıtta kullandığı makaleler ve metinler
- okunan PDF'in sayfaları

Kişinin adı, adresi, özel alanları, notları, etiketleri, diğer konuşmaları ve müşterinin gönderdiği dosyalar Yuva'da
kalır. Mesajlardaki e-posta adresleri, kart numaraları ve IBAN'lar maskelenir. Sağlayıcınızın ne sakladığını okuyun:
[Claude: API ve veri saklama](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention),
[Claude: veriler ne kadar saklanır](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data),
[OpenAI: verileriniz](https://developers.openai.com/api/docs/guides/your-data). 2026-12-22'de okunana göre: ikisi de
varsayılan olarak API verisiyle eğitim yapmaz; OpenAI kötüye kullanım kayıtlarını 30 güne kadar tutar; Claude
sayfalarında hem "varsayılan olarak saklanmaz" hem "30 gün içinde silinir" yazdığından ikisini de vaat etmiyoruz.

Temsilcinin ayarlarındaki **Önce müşteriye sor**, sohbet bileşeninin ve mobil SDK'ların ilk mesajdan önce sormasını
sağlar: "Yapay zekâ temsilcisine sor" ya da "Bir kişiyle görüş". Onay olmadan, taslaklar dahil, sağlayıcıya hiçbir şey
gitmez. E-postayla onay verilemediği için e-posta o zaman hiç yapay zekâ almaz. Oraya gizlilik sayfanızın bağlantısını
ekleyin; müşteriler onu "Önce yapay zekâ temsilcisi yanıtlar." satırının yanında görür.

Gizlilik sayfanıza uyarlayabileceğiniz bir paragraf. Hukuki danışmanlık değildir:

> Destek sohbetimizi önce bir yapay zekâ temsilcisi yanıtlar. Mesajlarınız yanıtı yazmak için {sağlayıcı} hizmetine
> gönderilir. Parola ya da kart numarası göndermeyin. İstediğiniz zaman bir kişiyle görüşmek isteyebilirsiniz.

## Maliyet ve bütçe

Sağlayıcıya siz ödersiniz. Güncel rakamlar panelde: model seçiminin (Ekonomik ya da Güçlü) altında 1.000 konuşma için
beklenen aralık, 50 yanıttan sonra ölçülen ortalamanız, her yanıtın maliyeti ve ayın toplamı. Bu, Yuva'nın liste
fiyatlarıyla yaptığı hesaptır; ödeyeceğiniz tutar sağlayıcının faturasındadır.

Aşağıdaki rakamlar 2026-12-22 tarihli bir tahmindir, konuşma başına üç yanıt içindir. "Sıcak" üç yanıtın kısa arayla,
"soğuk" (e-postadaki gibi) arayla gelmesi demektir. "Arama" bölümleri arar; "bütün" tüm bilgiyi her yanıtla gönderir.

| Model ve bilgi | İlk yanıt | Sonraki, sıcak | 1.000 konuşma | Türkçe |
|---|---|---|---|---|
| Ekonomik, arama | $0,0016 | $0,0009 | $4 – $5 | $5 – $6 |
| Ekonomik, bütün, 20.000 token | $0,0031 | $0,0007 | $5 – $9 | $6 – $12 |
| Ekonomik, bütün, 30.000 token | $0,0044 | $0,0008 | $6 – $13 | $8 – $17 |
| `gpt-6.1-terra`, arama | $0,0070 | $0,0050 | $17 – $21 | $22 – $27 |
| `gpt-6.1-terra`, bütün, 3.000 token | $0,0076 | $0,0026 | $13 – $23 | $17 – $30 |
| `claude-sonnet-5-6`, arama | $0,016 | $0,013 | $41 – $48 | $51 – $60 |
| `claude-sonnet-5-6`, bütün, 3.000 token | $0,018 | $0,008 | $34 – $54 | $41 – $67 |

Ekonomik, `claude-haiku-5-5` ya da `gpt-6-luna` modelidir. Türkçe metin İngilizcenin yaklaşık 1,3 katı, Almanca
yaklaşık 1,15 katıdır.

Bütçe UTC'ye göre takvim ayıdır, 1 ile 10.000 dolar arasında. Bütçeyi aşabilecek hiçbir istek başlatılmaz. %80'de
sahiplere ve yöneticilere posta gider; %100'de taslaklar ve dosya okuma dahil her şey durur, süren konuşmalar ekibe
geçer. Müşteri mesajları bir günde (UTC) bütçenin en çok beşte birini kullanabilir; üyelerin başlattığı işler bu paya
sayılmaz.

## Rapor

Raporlar › Yapay zekâ temsilcisi; yanıtlanan konuşmaları, nedene göre devirleri, insan olmadan kapananları, taslakların
ne olduğunu, ekibinkinin yanında değerlendirmeleri, yanlış işaretlenen yanıtları ve sahip ile yöneticiler için maliyeti
gösterir. "Yanıtı olmayan sorular" bunları "Eksik yanıtı yazın" ile listeler. API: `GET /v1/ai/report`, en çok 13 ay.

## Sınırlar

| Sınır | Değer |
|---|---|
| Bir kişi için yanıt ve taslak | 24 saatte 30 |
| Oturum açmamış ziyaretçiler için bir ağdan | saatte 60 |
| Bir e-posta kanalında | saatte 120 |
| Son kapatmadan beri bir konuşmada yapay zekâ yanıtı | 10 |
| Okunan en uzun mesaj | 2.000 karakter; sığmayan e-posta devredilir |
| Talimatlar | 4.000 karakter |
| Temsilcinin adı, devir metni | 40 ve 500 karakter |
| Gelen kutusu başına metin ve dosya | 200, açık kayıtta 50 ([`YUVA_AI_MAX_DOCUMENTS`](configuration.md#yapay-zekâ-temsilcisi)) |

Sağlayıcı yanıt vermez ya da anahtarı veya hesabı reddederse temsilci devreder; sahiplere ve yöneticilere posta ve
panelde bir uyarı gider.

## Neler yapmaz

Hiçbir işlem yapmaz, hesaplara, siparişlere ya da başka sistemlere erişimi yoktur. Müşterinin gönderdiği görselleri ve
dosyaları okumaz, web sitesi taramaz, posta gelen kutularında ve kişisel posta kutularında çalışmaz, hiçbir şey
çevirmez. [Headless](headless.md#taslakla-yanıtlayan-bot) sayfasındaki webhook botu değildir: o sizin kodunuzdur ve ne
gönderebileceğine [Botlar gönderebilir](headless.md#botlar-gönderebilir) karar verir. Yapay zekâ temsilcisi Yuva'nın
parçasıdır ve bu ayar ne derse desin kanal kanal açılır.

## Sunucunuz ve API için

- Sunucu ayarları: [`YUVA_AI`, `YUVA_AI_STUB`, `YUVA_AI_MAX_DOCUMENTS`](configuration.md#yapay-zekâ-temsilcisi).
- Kurallar: `ai_handed_over` tetikleyicisi ve `ai_state` koşulu ([Otomasyon](automation.md)).
- `conversation.ai_handed_over` webhook'u ([Webhooks](webhooks.md#olaylar)).
- İçe aktarma: eski mesajları `reopen: false` ile gönderin ki hiç yanıtlanmasın ([Headless](headless.md#müşterinin-mesajını-göndermek)).
- Asistanlar: dört [MCP aracı](mcp.md#araçlar).
- Kendi sohbet arayüzünüz: [kişi API'si](headless.md#kendi-sohbet-arayüzünüz).
- Tüm uçlar: [openapi.yaml](../../openapi/openapi.yaml) (`/v1/ai`, `/v1/inboxes/{inboxId}/ai`).
