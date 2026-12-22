# Web widget'ı

`<yuva-chat>` web sitenize canlı sohbet, ya da kendi ürününüzün içine bir konuşma akışı ekler. Her
sayfada ve her framework'te çalışır.

## 1. Sohbet kanalı oluşturun

Panelde: Ayarlar → gelen kutusu → Müşteriler nereden yazıyor → Web sitesi sohbeti. Widget'ı
gösterebilecek her origin'i ekleyin, örneğin `https://www.example.com`, sonra kanalın genel
anahtarını (`yuva_pk_…`) kopyalayın. Anahtar gizli değildir.

## 2. Sayfaya ekleyin

```html
<script src="https://support.example.com/yuva.js" defer></script>
<yuva-chat channel="yuva_pk_xxxxxxxxxxxxxxxx"></yuva-chat>
```

Bu, köşede yüzen bir düğme gösterir. Bundler ile: `npm install useyuva`, `import "useyuva/chat"` ve
`server` niteliğini atayın. Nuxt'ta: `nuxt.config` içinde `modules: ["useyuva/nuxt"]`,
`yuva: { server, channel }` ve `<YuvaChat />`. Siteniz Content Security Policy gönderiyorsa Yuva
sunucunuza `script-src` ve `connect-src` içinde izin verin (`https://` ve `wss://`).

## 3. Oturum açmış kullanıcılar

Backend'iniz o anki kullanıcı için bir [kimlik token'ı](identity.md) imzalar; widget onu ister:

```js
document.querySelector("yuva-chat").setIdentityToken(async () => {
  const response = await fetch("/api/yuva-identity-token");
  return response.ok ? (await response.json()).token : null;
});
```

Anonim ziyaretçiler için `null` döndürün. Giriş yapıldıktan sonra yeniden çağırın, çıkış yapıldıktan
sonra `signOut()` çağırın.

React ve Nuxt'ta fonksiyonu `identityToken` olarak verin. Sonraki bir render'da gelen yeni fonksiyon sohbeti yeniden
başlatmaz; değeri `null` yapmak ziyaretçinin oturumunu kapatır. Arada bu adım olmadan başka bir kullanıcı giriş
yapabiliyorsa `<YuvaChat>` bileşenine `key` olarak kullanıcının kimliğini verin.

## 4. Kendi düğmeniz

`launcher="hidden"` yüzen düğmeyi kaldırır. Sohbeti sayfanızdaki herhangi bir şeyden açın:

```html
<yuva-chat channel="yuva_pk_xxxxxxxxxxxxxxxx" launcher="hidden"></yuva-chat>
<button id="ask">Bu siparişi sorun</button>
<script>
  const chat = document.querySelector("yuva-chat");
  document.getElementById("ask").addEventListener("click", () => chat.compose({ text: "I have a question about order 42." }));
  chat.addEventListener("yuva-conversation-started", (event) => console.log(event.detail.conversationId));
</script>
```

`compose()`, metin mesaj alanında hazır olarak yeni bir konuşma açar. Ziyaretçi metni değiştirebilir ve kendisi
göndermeden hiçbir şey gitmez. Daha önce yazdığı metin kalır, sizinki onun altına eklenir. Panel kapanınca odak
düğmenize döner.

React'te `useyuva/react` içindeki `<YuvaChat>` nitelikleri prop olarak alır:

```tsx
import { useRef } from "react";
import { YuvaChat, type YuvaChatHandle } from "useyuva/react";

function Support() {
  const chat = useRef<YuvaChatHandle>(null);
  return (
    <>
      <button onClick={() => chat.current?.compose({ text: "Hello" })}>Contact us</button>
      <YuvaChat ref={chat} server="https://support.example.com" channel="yuva_pk_…" launcher="hidden" />
    </>
  );
}
```

Olayları `onOpen`, `onClose`, `onUnread`, `onConversationStarted` ve `onMessageSent`'tir. Nuxt'ta
`<YuvaChat launcher="hidden" />` `@open`, `@close`, `@unread`, `@conversation-started` ve `@message-sent`
olaylarını yayar. İkisinde de ref üzerinde `open()`, `close()`, `compose()` ve `<yuva-chat>` öğesinin kendisi
olan `element` bulunur.

## 5. Tema ve konum

Sohbet, ziyaretçinin açık ya da koyu ayarını izler. Sitenizin kendi anahtarı varsa `theme` niteliğini `light`,
`dark` ya da `auto` (varsayılan) yapın. Yüzen düğmeyi, paneli ve içindeki uygulamaları kapsar, sayfa açıkken de
değişir:

```js
document.querySelector("yuva-chat").setAttribute("theme", "dark");
```

React ve Nuxt'ta bu, `theme` prop'udur.

İki CSS özel özelliği yüzen düğmeyi ve paneli köşeden uzaklaştırır; örneğin bir çerez çubuğunun üstüne:

```css
yuva-chat {
  --yuva-offset-x: 24px;
  --yuva-offset-y: 88px;
}
```

`--yuva-offset-x` düğmenin bulunduğu kenara, `--yuva-offset-y` alt kenara olan uzaklıktır. İkisi de varsayılan olarak
`20px`'tir ve sıfır için bile birim ister (`0px`). Panel ekranda kalmak için küçülür. Telefonlarda çentik ve ana ekran
göstergesi çevresindeki güvenli alanlar, sayfanızın viewport meta etiketinde `viewport-fit=cover` varsa eklenir.
`embedded` düzeni ve 480 px'e kadar genişlikteki ekranlarda tam ekran açılan panel bu uzaklıkları kullanmaz.

## Ziyaretçi neler görür

Panel bir ana ekranla açılır: kimlerin çevrimiçi olduğu, devam edilecek son konuşma ve yeni mesaj
yazma düğmesi. Konuşmada gün ayırıcıları, "katıldı" ve "kapatıldı" satırları, ek kartları
(yükleniyor, başarısız ve gönderildi), yazıyor göstergesi, ekibin okuduğu son mesajın altında "Görüldü"
ve ziyaretçi yukarı kaydırdığında okunmamış sayısını gösteren "en sona git" düğmesi bulunur. Mesaj
kutusu dosyaları, yapıştırılan görselleri ve tarayıcı izin veriyorsa sayfanın ekran görüntüsünü kabul
eder. Dosyalar açık bir konuşmanın üzerine sürüklenerek de eklenebilir; konuşma bu sırada "Eklemek için dosyaları
bırakın" yazısını gösterir. Bir mesaja en fazla 10 dosya eklenir.

Gelen kutusunun çalışma saatleri dışında Ana ekran ve konuşmanın başlığı ekibinizin ne zaman döneceğini söyler, örneğin
"Şu anda uzaktayız. Dönüş: yarın 09:00". Bugün, yarın, altı gün içindeyse haftanın günü, daha sonraysa tarih, ziyaretçinin
dilinde ve saat diliminde yazılır. Kapalı günler atlanır. Widget o saatte ayarlarını yeniden okur. Haftalık çalışma
saatleri yoksa ya da bu saatlerde kimse çevrimiçi değilse `live` gelen kutusundaki konuşma yalnızca "Şu anda uzaktayız"
yazar.

Ana ekran ayrıca aynı panelin içinde uygulamalar açar; her biri yalnızca kanalda ihtiyaç duyduğu
şey varsa görünür ve ilk kullanımda yüklenir. **Geri bildirim** bir kategori, metin ve dosyaları
ziyaretçinin mesajlarında bulacağı bir geri bildirim konuşması olarak gönderir. **Durum**, gelen
kutusunun yayımlanmış durum sayfasını gösterir: genel durum, son 60 günüyle bileşenler, açık ve
yakın zamanlı olaylar. **Güncellemeleri al** ziyaretçiyi gelen kutusunun herkese açık posta
listelerine abone eder ve onay metnini gösterildiği haliyle gönderir. **Yardım merkezi**, gelen
kutusunun yayımlanmış bir [yardım merkezi](help-center.md) olduğunda görünür ve Ana ekranda bir
arama alanı da belirir: ziyaretçinin bulunduğu sayfaya uyan makaleleri, popüler olanları ve
koleksiyonları gösterir, makaleleri panelin içinde "Bu yararlı oldu mu?" sorusuyla açar (Hayır'dan sonra [neyin eksik olduğunu](help-center.md#web-widgetında) sorar) ve bir
"Bize yazın" düğmesiyle biter. Bir makaleyi okuduktan sonra başlayan konuşma onu kaydeder; ekibinizin
yanıtta gönderdiği makale de aynı uygulamada açılır. **Yol haritası**, gelen kutusunun herkese açık bir [yol haritası panosu](roadmap-board.md) olduğunda görünür: aşamaya ve oya göre fikirler, yanıtlarıyla bir fikir ve Fikir öner. Oy vermek ve öneri yazmak giriş ister; ziyaretçinin kimlik token'ı yoksa okuyucu penceresi açılır. **Yenilikler**, gelen kutusunun kaydı olan yayınlanmış bir [Yenilikler](whats-new.md) değişiklik günlüğü olduğunda görünür: okunmamış sayılı bir kutucuk, sonra kayıtlar yeniden eskiye etiketleri, tarihi, görseli ve metniyle.

Ziyaretçi yeni bir konuşmanın ilk mesajını yazarken widget, mesaj alanının üstünde yardım merkezinden en fazla üç
makale önerir. Arama, en az 12 karakter yazılıp yazmaya 0,6 saniye ara verildiğinde yapılır. Makale panelin içinde
açılır, Geri gönderilmemiş metne döndürür ve konuşma o makaleyi kaydeder. Ziyaretçi önerileri, o konuşma başlayana
kadar kapatabilir. Bunun için yazılan metnin ilk 200 karakteri, ziyaretçi mesajı göndermeden önce Yuva sunucunuzun
yardım aramasına gider. Bu arama oturum ya da kişi oluşturmaz ve yardım merkezinin raporunda sayılmaz. Yayımlanmış
bir yardım merkezi yoksa hiçbir şey aranmaz.

Bir üyenin kaldırdığı mesaj, konuşmada ve konuşma listesindeki önizlemesinde "Bu mesaj kaldırıldı" olarak görünür;
panel açıkken canlı güncellenir.

Seçtiğiniz sayfalarda, kapalı düğmenin üstünde bir [proaktif mesaj](#proaktif-mesajlar) yanıt önizlemesi görünümünde
çıkar: ürününüzün adı ve metnin ilk iki satırı. Bunun için düğme görünür olmalı, ziyaretçi sohbet edebilmeli, ekranda yanıt
önizlemesi ve kapanmamış bir konuşma bulunmamalıdır. Gecikme yalnızca sayfanın görünür olduğu süreyi sayar; başka bir
yola geçmek, sayfa yenilenmeden değişen sitelerde de süreyi baştan başlatır. Aynı anda tek mesaj görünür: sıranızda süresi
dolan ilk mesaj. Mesajı açmak henüz konuşma başlatmaz: metin, yeni bir konuşmada ekibinizin mesajı olarak durur; oturumu,
kişiyi ve konuşmayı yalnızca ziyaretçinin yanıtı oluşturur. Bir mesajı açan, o görünürken sohbeti açan ya da mesajı kapatan
ziyaretçi, siz metni, bir çeviriyi ya da bir sayfayı değiştirene kadar onu o tarayıcıda yeniden görmez; bir mesaj
kapatıldıktan sonra o sekmede başka mesaj çıkmaz. Beş dakikadan eski ayarlar, mesaj gösterilmeden önce yeniden okunur.

[Sohbet öncesi form](#kanal-ayarları) açıksa widget anonim ziyaretçilere adlarını, e-posta adreslerini ya da ikisini
sorar:

- **İlk mesajdan önce**, yeni konuşmanın mesaj alanının üstünde. Zorunlu alanlar doldurulana kadar mesaj gönderilemez.
  Bilgiler mesajdan hemen önce kaydedilir; yazmadan ayrılan ziyaretçi için kişi oluşturulmaz.
- **İlk mesajdan sonra**, konuşmanın sonunda; Kaydet ile, zorunlu alan yoksa Geç ile. Zorunlu bir alan kaydedilene
  kadar yeni mesajlar bekler.

Oturum açmış kullanıcılara ve kişide zaten olan bilgiler için hiç sorulmaz. Bilgiler kaydedilemezse mesaj, nedeniyle
birlikte alanında kalır.

Kimse çevrimiçi değilse ve kanal e-posta adresi istiyorsa konuşma, ziyaretçi daha önce vermediyse bir adres ister. Ziyaretçi adresi
kaydedince konuşma onay bağlantısının gönderildiğini söyler (Adresi değiştir ve Tekrar gönder ile),
adres geri döndüğünde ya da sayfa açıkken bağlantının 24 saatlik süresi dolduğunda yeniden adres ister, onaylanınca
sessiz bir satır gösterir. Panel, [`theme`](#5-tema-ve-konum) vermediyseniz
`prefers-color-scheme` değerini izler, vurgu rengi olarak kanalın
başlatıcı rengini kullanır; sayfada Geist yazı tipi varsa onu, yoksa sistem yazı tipini kullanır.

Yanıtlar, yazılan bir adrese yalnızca ziyaretçi onayladıktan sonra e-postayla gider: herkes herhangi bir adresi
yazabilir, bu yüzden onaydan önce ona onay bağlantısından başka bir şey gitmez. Onay bağlantıları sınırlıdır:
aynı ağdan adres başına günde 3, sunucuda adres başına günde 10, ziyaretçi başına günde 6, ağ ve çalışma alanı
başına günde 30 ve çalışma alanı başına günde 2.000. Bir sınır bağlantıyı tuttuğunda hiçbiri gitmez ve
ziyaretçinin `email_confirmation` durumu `limited` olur ([ayrıntılar](headless.md#ziyaretçinin-adı-ve-e-posta-adresi)).
Arka ucunuzun `email_verified` olarak işaretlemediği bir kimlik token'ı `email` değeri aynı şekilde tek bir onay
bağlantısı alır; `email_verified: true` ise onu hemen ziyaretçinin adresi yapar.

Sohbet aynı tarayıcı sekmesinde sayfadan sayfaya ziyaretçiyle kalır: sonraki sayfa yüklendiğinde açık panel aynı
ekranda yeniden açılır, yazılıp gönderilmemiş metin de kendi konuşmasında durur. Eklenen dosyalar saklanmaz. Artık
bulunmayan bir konuşma ya da uygulama yerine ana ekran açılır. Oturum açmış kullanıcılarda bu, sayfa kimlik
token'ını verene kadar bekler. `embedded` düzeni ekranı ve metni geri getirir.

Üyeler panelde, konuşmanın yanındaki Bağlantılar bölümünde konuşmanın başladığı sayfayı "Sayfa" olarak görür. Ziyaretçi
başka bir sayfadan yazdığında altındaki "Son sayfa", en son mesajının sayfasına bağlantı verir; konuşma açıkken de
güncellenir. Daha önceki sayfalar saklanmaz.

## Yapay zekâ temsilcisi

Sohbet kanalında [yapay zekâ temsilcisi](ai-agent.md) kendisi yanıtlıyorsa bileşen ilk mesajdan önce gizlilik
bağlantınızla birlikte "Önce yapay zekâ temsilcisi yanıtlar." der ve temsilcinin mesajlarını "Yapay zekâ" diye işaretler.
Önce müşteriye sorulması açıksa ziyaretçi "Yapay zekâ temsilcisine sor" ya da "Bir kişiyle görüş" seçer; seçim
yapılmadan gönderilen mesaj ekibe gider. Temsilci yanıt verirken mesaj alanının altında "Bir kişiyle görüş" durur. Gömme
kodunda ayarlanacak bir şey yoktur.

## Sohbet kapalıyken gelen yanıtlar

Bir üyenin ya da botun yeni yanıtı, o sırada sohbete bakmayan ziyaretçiye de ulaşır:

- **Önizleme.** Kapalı düğmenin üstündeki küçük balon, kimin yazdığını ve metnin iki satırını gösterir (metin yoksa
  "Ek"); yalnızca en yeni yanıt görünür. Tıklayınca o konuşma açılır; ziyaretçi balonu kapatabilir. Yanıt okununca,
  kapatılınca ya da kaldırılınca balon gider, bunlar başka bir sekmede olsa da. Sayfa yüklendikten sonra, okunmamış
  yanıtı henüz önizlenmemiş ya da kapatılmamış tek bir konuşma gösterilir. `launcher="hidden"` ile ve `embedded`
  düzeninde önizleme yoktur.
- **Sayfa başlığı.** Sekme arka plandayken başlığın başında okunmamış konuşma sayısı durur: `(2) Fiyatlar`. Ziyaretçi
  dönünce ya da konuşmaları okuyunca eski haline gelir; bu arada sayfanızın verdiği başlık korunur.
- **Ses.** [Yanıt sesi](#kanal-ayarları) ayarını açana kadar kapalıdır. Sohbet kapalıyken ya da sekme arka plandayken
  kısa bir ses çalar; kaç sekme açık olursa olsun yanıt başına bir kez. Tarayıcılar buna ancak ziyaretçi sayfada bir
  yere tıkladıktan ya da tuşa bastıktan sonra izin verir. Sohbetin ana ekranının başlığındaki düğme sesi kapatır ve
  tarayıcı bunu hatırlar.

Widget, tarayıcının bildirim iznini hiçbir zaman istemez.

## Klavye ve ekran okuyucular

- Yanıt önizlemesi sekme sırasında başlatıcıdan önce gelir, ekran okuyucuya bir kez ve araya girmeden duyurulur, odağı
  hiçbir zaman almaz. Üzerindeyken `Escape` onu kapatır.
- Paneli başlatıcıyla, `open()` ya da `openApp()` ile açmak odağı panele taşır: bir konuşmada mesaj alanına,
  diğer ekranlarda ekranın başlığına ya da ilk denetimine. Her yeni ekran aynısını yapar; yeni bir mesaj ya da
  değişen bir ayar odağı yerinde bırakır.
- `Escape`, odak paneldeyken de başlatıcıdayken de paneli kapatır ve odak başlatıcıya döner. İçinde metin olan
  bir arama alanında ilk `Escape` alanı temizler.
- En fazla 480 px genişliğindeki ekranlarda açık panel sayfayı kaplar: kalıcı (modal) bir iletişim kutusudur ve
  `Tab` panelin içinde kalır.
- Sayfanız yüklenirken hiçbir şey odağı almaz: ne `embedded` düzeni, ne `open` niteliği, ne de
  önceki sayfadan geri gelen panel. `open` niteliğini sonradan eklemek de odağı taşımaz; bunun için `open()`
  çağırın.

## Widget neleri saklar

Widget oturumunu sayfanızın `localStorage` alanında tutar; böylece ziyaretçinin konuşması sayfa
yenilenince kaybolmaz. Açık sohbetin durumunu ise sekmeyle birlikte silinen `sessionStorage` alanında
tutar. Her şey sayfanızın origin'ine bağlıdır.

| Anahtar | İçerik |
|---|---|
| `yuva:<channel>` | Oturum token'ı ve süresi, anonim ziyaretçi kimliği ve düğmenin durumu. |
| `yuva:<channel>:tab` (`sessionStorage`) | Panelin açık olup olmadığı, ekranı, her konuşmanın gönderilmemiş metni (her biri en fazla 65.536 karakter), makale önerilerinin kapatılıp kapatılmadığı, sohbet öncesi formun kaydedilip kaydedilmediği ya da geçilip geçilmediği (forma yazılanlar asla), yanıtlanmakta olan proaktif mesaj ve kimlik token'ının `sub` değeri. `sessionStorage` yoksa hiçbir şey geri gelmez. |
| `yuva:<channel>:replies` | En fazla 50 konuşma için önizlenen, kapatılan ya da okunan son yanıtın zamanı, ses çalan son yanıtın zamanı ve ziyaretçinin sesi kapatıp kapatmadığı. Mesaj metni yoktur. |
| `yuva:<channel>:proactive` | Ziyaretçinin açtığı ya da kapattığı en fazla 50 proaktif mesajın id'si ve `revision` değeri. `sessionStorage` içindeki aynı anahtar, bu sekmede bir mesajın kapatıldığını belirtir. |
| `yuva:reader:<server> <channel>` | Bir okuyucu dokümantasyon sayfasında oturum açtıktan sonra okuyucu token'ı. |

Token'lar rastgele metinlerdir; Yuva onları yalnızca özetlenmiş olarak saklar ve istediği an
sonlandırabilir. Depolama sizin origin'inize ait olduğundan sayfanıza enjekte edilen bir betik (XSS)
onları okuyabilir ve token'ın süresi dolana ya da sonlandırılana kadar o ziyaretçi gibi davranabilir.
Yapabilecekleriniz:

- **Oturumu kapatın.** `signOut()` oturumu sunucuda sonlandırır ve depolamadan siler; ziyaretçi kimliği,
  düğme durumu, kapatılmış ses ayarı ve görülmüş proaktif mesajlar kalır. Açık ekranı, gönderilmemiş metni ve eklenen dosyaları da temizler; başka bir
  kullanıcının kimlik token'ı da aynısını yapar. `readerSignOut()` okuyucu token'ını sonlandırır ve anahtarını temizler.
  Kullanıcınız uygulamanızdan çıkarken ikisini de çağırın.
- **Oturum açmış kullanıcılar için kimlik token'ı kullanın.** Backend'inizin imzaladığı
  [kısa ömürlü bir token](identity.md) kullanıcının kim olduğunu kanıtlar; saklanan oturum tek güvence
  olmaz.
- **Content Security Policy gönderin** ve `script-src` değerini güvendiğiniz kaynaklarla sınırlayın;
  enjekte edilen betiklere karşı asıl korumadır.
- **Kendi arayüzünüzü yazıyorsanız token'ı `localStorage` dışında tutun.** `createYuvaClient()` bir
  `storage` seçeneği alır: `getItem` ve `setItem` olan herhangi bir nesne, örneğin `sessionStorage`'ı
  saran ya da değerleri bellekte tutan biri. `<yuva-chat>` öğesinde böyle bir seçenek yoktur ve her
  zaman `localStorage` kullanır; `localStorage` yoksa bellek kullanılır.

## shadcn/ui ile

[shadcn/ui](https://ui.shadcn.com) kullanan ve sohbeti kendi kodu olarak isteyen React siteleri için. Bloklar aynı sohbet
kanalını ve ayarlarını kullanır:

```sh
npx shadcn@latest add https://useyuva.com/r/yuva-chat.json
```

```tsx
import { YuvaChat } from "@/components/yuva-chat";

<YuvaChat server="https://support.example.com" channel="yuva_pk_…" />
```

- **Sonraki açılış**: gelen kutusu kapalıyken adın altındaki satır, widget'taki gibi ekibinizin ne zaman döneceğini
  söyler. Hook satırı gece yarısı yeniler ve gelen kutusu açılınca ayarları yeniden okur.
- **Sohbet öncesi form**: `YuvaChatComposer` formu, kanalın ayarına göre ilk mesajdan önce ya da sonra, mesaj alanının
  üstünde widget'ın kurallarıyla gösterir. Geç ve Kaydet, kişi başına `sessionStorage`'da hatırlanır
  (`yuva:<kanal>:pre-chat-skipped`, kişinin kimliği). Mesaj alanını kendiniz yazıyorsanız `useYuvaChat()` içindeki
  `asking`, `saveDetails()` ve `skipDetails()` değerlerini kullanın.
- **Dil**: etiketler varsayılan olarak İngilizcedir. `labels` ile birlikte aynı dili `locale` olarak verin, örneğin
  `labels={{ awayTomorrow: (time) => … }} locale="tr"`.

Sohbetin nerede duracağına sayfanız karar verir; bu yüzden bloklarda yüzen düğme, yanıt önizlemesi, ses ve proaktif mesaj
yoktur. Form ve sonraki açılış, 0.8.0'dan yeni bir `useyuva` ister. Daha önce kurduğunuz blokları güncellemek için komutu
`--overwrite` ile yeniden çalıştırın; o dosyalardaki değişikliklerinizin yerine geçer.

## Sorun giderme

- **Hiçbir şey görünmüyor**: sayfanın origin'ine izin verilmemiş (konsol adını yazar) ya da anahtar
  yanlış.
- **"Sign in to chat with us."**: kanal anonim ziyaretçilere kapalı ve token verilmemiş.

## Widget'ın yüklendiği siteler

Widget'ı gömdükten sonra sitenize ulaştığını denetleyin: bir sohbet kanalı için `GET /v1/channels/{channelId}` (ve
`GET /v1/inboxes/{inboxId}/channels`) `origins_seen` listeler: widget'ın yüklendiği web origin'leri, en son görülen önce;
her biri `origin`, `allowed`, `first_seen_at` ve `last_seen_at` taşır. Panel bunu kurulumda "Sohbet sitenizde yüklendi"
olarak gösterir ve reddedilen bir origin'i izin verilene çevirmeyi önerir.

- İzin verilen bir origin, widget orada yüklendiğinde ya da sohbet başlattığında kaydedilir. Reddedilen bir origin,
  geçerli bir kanal anahtarı olan bir sayfa geri çevrildiğinde kaydedilir: İzin verilen kaynaklara ekleyin, izinli olur.
- Yalnızca sunucunuzun kendisi olmayan `https` origin'leri kaydedilir; ziyaretçi hakkında hiçbir şey kaydedilmez. Bir
  kanal en çok 20 reddedilmiş origin tutar, 90 gündür görülmeyen origin silinir. `last_seen_at` saatte en çok bir kez
  ilerler.
- Listeyi sahipler, yöneticiler ve `inboxes:read` yetkili anahtarlar görür. Bir origin ilk kez görüldüğünde ve reddedilmiş ile
  izinli arasında değiştiğinde `channel.origin_seen` türünde bir gerçek zamanlı mesaj gelir. Bu bir webhook değildir.

## Başvuru

### Nitelikler

| Nitelik | Anlamı |
|---|---|
| `channel` | Sohbet kanalının genel anahtarı. Zorunlu. |
| `server` | Yuva sunucusunun adresi. Varsayılan, `yuva.js`'nin yüklendiği yer. |
| `layout` | `launcher` (varsayılan) ya da sayfanızın içinde bir akış için `embedded`; ona bir yükseklik verin. |
| `launcher` | `hidden`: yüzen düğme yoktur; sohbeti aşağıdaki metotlarla açın. |
| `theme` | `light`, `dark` ya da `auto` (varsayılan, ziyaretçinin ayarı). Canlı değişir. |
| `locale` | [47 dilden](#diller) biri; örneğin `en`, `tr`, `de`, `pt-BR` ya da `ar`. Varsayılan tarayıcının dili; Yuva'da olmayan bir dil İngilizceye döner. Kanalın karşılaması da bu dili izler, sayfa açıkken değiştirdiğinizde de. |
| `dir` | `ltr` ya da `rtl`. Varsayılan, dilin yazım yönü. |
| `identity-token` | Bir token metni; genellikle `setIdentityToken` daha iyidir. |
| `open` | Varsa panel açıktır. Odağı almadan açılır. |
| `app-version`, `build` | Sitenizin ya da uygulamanızın sürümü; [uygulama ve cihaz bilgileriyle](headless.md) gönderilir. |
| `client-info` | `off`: uygulama ve cihaz bilgisi gönderilmez, sonraki mesajlarla sayfa da gönderilmez; yeni bir konuşma başladığı sayfayı yine belirtir. |

### Diller

Pencere 47 dil konuşur: `en`, `tr`, `de`, `fr`, `fr-CA`, `es`, `es-MX`, `pt-BR`, `pt-PT`, `it`, `nl`, `sv`, `da`, `nb`, `fi`, `pl`, `cs`, `sk`, `sl`, `hr`, `hu`, `ro`, `ca`, `ja`, `ko`, `zh-Hans`, `zh-Hant`, `ru`, `uk`, `el`, `id`, `ms`, `ar`, `he`, `ur`, `hi`, `bn`, `mr`, `pa`, `gu`, `or`, `kn`, `ml`, `ta`, `te`, `th`, `vi`. Arapça, İbranice ve Urduca sağdan sola dizilir. `pt-BR`, `zh-TW` ya da `es-AR` gibi bir etiket bunlardan en yakınını seçer; `no` ve `nn` için `nb` kullanılır. Listede olmayan bir dil İngilizceye döner.

### Metotlar ve olaylar

| Üye | Anlamı |
|---|---|
| `open()`, `close()`, `toggle()`, `isOpen` | Düğmenin açtığı panel. |
| `compose({ text? })` | Mesaj alanında `text` ile yeni bir konuşma açar; metin kendiliğinden gönderilmez. |
| `yuva-open`, `yuva-close` olayları | Düğmenin paneli açıldı ya da kapandı. `embedded` düzeni bunları göndermez. |
| `yuva-conversation-started` olayı | Ziyaretçi bir konuşma başlattı, Geri bildirim uygulamasından da olabilir; `detail.conversationId`. |
| `yuva-message-sent` olayı | Ziyaretçinin bu sekmede gönderdiği mesaj sunucuya ulaştı, konuşmanın ilk mesajı da dahil; `detail.conversationId`. |
| `unread`, `yuva-unread` olayı | Henüz görülmemiş yanıtlar; olayda `detail.count` bulunur. |
| `setIdentityToken(fn)`, `signOut()` | Oturum açmış kullanıcılar, yukarıdaki gibi. |
| `rate(conversationId, "good" \| "bad", comment?)` | Kapalı bir konuşmayı değerlendirir; yapamadığında `409 already_rated` ya da `rating_unavailable`. |
| `openApp(kind, params?)` | Paneli bir uygulamada açar: `"help"` (`{ article }` ya da `{ query }`), `"feedback"`, `"status"`, `"subscribe"`, `"roadmap"` (`{ idea }` o fikri açar) ya da `"whats-new"` (`{ entry }` o kaydı açar). |

Olaylar mesaj metnini hiçbir zaman taşımaz. `yuva-unread` dışında hepsi yukarı doğru yayılır, yani `document`
üzerinde dinleyebilirsiniz; `yuva-unread` olayını öğenin kendisinde dinleyin.

### Kanal ayarları

| Ayar (API alanı) | Anlamı |
|---|---|
| İzin verilen kaynaklar (`allowed_origins`) | 1 ile 20 arası origin, birebir karşılaştırılır. |
| Anonim ziyaretçiler (`allow_anonymous`) | Kimlik token'ı olmayan ziyaretçiler sohbet edebilir. |
| Çevrimdışıyken e-posta adresi iste (`ask_email_offline`) | Kimse müsait değilken adres ister. Okunmamış yanıtlar `YUVA_CHAT_EMAIL_DELAY` (varsayılan 5 dakika) sonra e-postayla gönderilir. Gelen kutusunda bir e-posta kanalı gerekir. |
| Karşılama mesajı (`greeting`) | İlk mesajdan önce gösterilir. |
| Dile göre karşılama mesajı (`greeting_translations`) | Dil etiketine göre en çok 50 metin, örneğin `{"tr": "Merhaba", "pt-BR": "Olá"}`; diğer her dil `greeting` metnini görür, bu yüzden o da zorunlu olur. Widget'ın `locale` değeri, yoksa tarayıcının dili belirler: `pt-BR` için ayrı bir metin yoksa `pt` metni kullanılır. |
| Düğme (`launcher`) | `position` ve `color` (`#rrggbb`). |
| Güncellemeleri duyur (`announce_updates`) | Varsayılan olarak kapalı. Okunmamış mesaj yokken başlatıcı, okunmamış [Yenilikler](whats-new.md#4-widget-içinde) kayıtlarının sayısını gösterir. |
| Yeni yanıtların önizlemesini göster (`reply_preview`) | Varsayılan olarak açık. Kapalı düğmenin üstünde yeni yanıtın [önizlemesini](#sohbet-kapalıyken-gelen-yanıtlar) gösterir. |
| Yeni yanıtlarda ses çal (`reply_sound`) | Varsayılan olarak kapalı. Yeni yanıtta ziyaretçinin kapatabildiği kısa bir [ses](#sohbet-kapalıyken-gelen-yanıtlar) çalar. |
| E-postayla konuşma dökümü (`transcript`) | Varsayılan olarak açık. Ziyaretçi bir konuşmanın kopyasını [e-postayla isteyebilir](#konuşma-dökümleri), yalnızca onayladığı bir adrese. Gelen kutusunda bir e-posta kanalı gerekir. Panelde **Ziyaretçiler konuşmayı kendilerine e-postayla gönderebilir** seçeneğiyle, API veya [MCP](mcp.md) ile ayarlanır. |
| Ad iste, E-posta iste, Ne zaman sorulsun (`pre_chat`) | Sohbet öncesi form; varsayılan olarak kapalı. `name` ve `email` ayrı ayrı `off`, `optional` ya da `required` olur; `timing` ise `before_first_message` ya da `after_first_message`. Yalnızca anonim ziyaretçilere sorulur. Yazılan adrese yanıt ulaşması için gelen kutusunda bir e-posta kanalı gerekir. Sunucu bu bilgiler olmadan gelen mesajı asla reddetmez. Bkz. [ziyaretçi neler görür](#ziyaretçi-neler-görür). |

Panelde sahipler ve yöneticiler bu ayarları kanalın sayfasından, ürün ayarlarındaki Kanallar bölümünden
değiştirir. "Dile göre karşılama mesajı", karşılama mesajının altındadır: bir dil ekleyin, metnini yazın ve kaydedin.
Ürünün kendi karşılama mesajı ve dilleri, ürün ayarlarındaki Sohbet bölümündedir; kendi karşılama mesajı olan bir
kanal yalnızca kendi metinlerini kullanır. Gelen kutusuna erişimi olan temsilciler aynı sayfaları salt okunur görür.

API üzerinden: sahip ya da yönetici olarak, `kind: "chat"` ve bir `chat` nesnesiyle
`POST /v1/inboxes/{inboxId}/channels`.

Bir sohbet kanalı, `attachments` ile sunucunun [ek sınırlarını](configuration.md#ekler-ve-depolama) da daraltabilir.
Widget bunları okur: çok büyük ya da başka türde bir dosyayı yüklemeden önce bir notla reddeder, dosya seçiciyi
izinli türlerle sınırlar ve hiçbir tür izinli değilse ek düğmesini ile ekran görüntüsü seçiciyi gizler. Sürüklenip
bırakılan dosyalar da aynı kurallara uyar; hiçbir tür izinli değilse hiçbir şey eklenmez. Sahipler ve
yöneticiler bunları panelde kanalın ayarlarındaki Ekler bölümünden belirler.

### Konuşma dökümleri

Ziyaretçi bir konuşmanın kopyasını e-postayla isteyebilir: açık bir konuşmanın başlığındaki "Diğer seçenekler" menüsünde
"Bu konuşmayı bana e-postayla gönder" bulunur.

- Doğrulanmış bir adrese hemen gönderilir ve widget adresi yazarak gönderildiğini söyler.
- Doğrulanmış adres yoksa widget bir adres ister; ziyaretçinin daha önce yazdığı adres alanda hazır gelir. Sonra "Onaylamak
  için e-postanızı kontrol edin" yazar. Ziyaretçi konuşma açıkken onaylarsa yazı, gönderildiğini söyleyecek şekilde değişir.
- "Daha sonra yeniden deneyin": döküm ya da onay bağlantısı sınırına ulaşıldı. "Bu adres e-posta alamıyor": adrese giden
  posta geri döndü ya da spam olarak bildirildi; ziyaretçi başka bir adres yazabilir.

Kendi sohbetiniz [headless istemcinin](headless.md#dökümler-ve-bölünen-konuşmalar) `sendTranscript()` metodunu ya da istemci
API'sini ziyaretçinin oturum jetonuyla çağırır:

```sh
curl -X POST https://support.example.com/client/v1/conversations/$ID/transcript \
  -H "Authorization: Bearer $SESSION_TOKEN" -H "Origin: https://www.example.com" \
  -H "Content-Type: application/json" -d '{"email": "jane@example.com"}'
```

- `{"state": "sent"}`: adres doğrulanmıştır ya da `email` verilmemiştir ve ziyaretçinin doğrulanmış bir adresi vardır.
- `{"state": "confirm_email"}`: ziyaretçi önce adrese gönderilen onay bağlantısını açar; döküm bunun ardından gönderilir.
  Kimsenin onaylamadığı bir adrese konuşmadan hiçbir şey gitmez.

Widget bunu yalnızca oturumdaki gelen kutusunun `chat.transcript` alanı `true` iken sunar; sohbetiniz de öyle yapmalıdır: ayar açıktır ve gelen kutusunda
gönderebilen bir e-posta kanalı vardır. Bir ziyaretçi bir konuşma için günde en çok 3, toplamda günde en çok 5 döküm alır. Mobil
SDK'larda döküm yoktur. Dökümün içeriği [Konuşma dökümü gönderme](email.md#konuşma-dökümü-gönderme) bölümünde anlatılır.

### Proaktif mesajlar

Bir sohbet kanalı, seçtiğiniz sayfalardaki ziyaretçiler için en çok 20 mesaj tutabilir; örneğin `/pricing` sayfasında
"Planlarla ilgili sorunuz mu var?". Sahipler ve yöneticiler bunları panelde, kanalın sayfasındaki "Proaktif mesajlar"
bölümünden yönetir; temsilciler orada okuyabilir. Bunları düğmeli (`launcher`) düzen
[gösterir](#ziyaretçi-neler-görür).

Bir mesajı adı, metni, sayfaları ve gecikmesiyle ekleyin; gerekirse metnini başka dillerde de yazın. Satırındaki anahtar
mesajı hemen açar ya da kapatır. Sırayı değiştirmek için satırı tutamacından sürükleyin, tutamaçtayken Alt ile ok
tuşlarına basın ya da satırın menüsünü kullanın; düzenleme ve silme de bu menüdedir. Her satır, mesajın kaç konuşma
başlattığını gösterir.

Sahipler, yöneticiler ve `inboxes:manage` yetkili anahtarlar bunları API ya da [MCP](mcp.md) üzerinden de yönetir:

```sh
curl -X POST "$YUVA_URL/v1/channels/$CHANNEL_ID/proactive-messages" \
  -H "Authorization: Bearer $YUVA_API_KEY" -H "Content-Type: application/json" \
  -d '{"name": "Pricing", "text": "Questions about a plan?", "url_patterns": ["/pricing"], "delay_seconds": 20}'
```

| Alan | Anlamı |
|---|---|
| `name` | 1 ile 80 karakter arası, yalnızca ekibiniz için. |
| `text` | Ziyaretçinin gördüğü metin: 1 ile 500 karakter arası düz metin. |
| `translations` | `greeting_translations` gibi, dil etiketine göre metin; diğer her dil `text` metnini görür. |
| `url_patterns` | 1 ile 10 arası yol. Her biri `/` ile başlar ve sorgu ile parça (`#`) olmadan yolun tamamıyla karşılaştırılır; `*` her karakterle eşleşir, yani `/billing/*`, `/billing/` altındaki her şeyi kapsar. |
| `delay_seconds` | Ziyaretçinin önce eşleşen sayfayı ne kadar süre gördüğü: 0 (varsayılan) ile 3600 arası. |
| `business_hours_only` | Varsayılan olarak kapalı. Yalnızca gelen kutusunun çalışma saatlerinde sunulur. |
| `enabled` | Varsayılan olarak açık. |

Aynı yola `GET`, mesajları sırasıyla ve her biri için başlattığı konuşma sayısı olan `conversations` ile (çöp kutusu
hariç) listeler. Bir mesaj gösterildiğinde ya da kapatıldığında sunucuya hiçbir şey gönderilmez, bu yüzden görüntülenme
sayısı yoktur. `…/proactive-messages/{proactiveMessageId}` üzerinde `PATCH` ve `DELETE` birini değiştirir ve siler;
hepsini sayan `{"ids": [...]}` ile `PUT …/proactive-messages/order` sırayı belirler. Metin, bir çeviri ya da bir desen
değişince `revision` artar.

İstemci API'si, etkin olanları gelen kutusu ayarlarının `chat.proactive_messages` alanında ziyaretçinin dilindeki
metinle sunar. Ziyaretçi birini yanıtladığında konuşma o metni taşıyan bir sistem mesajıyla başlar, böylece ekibiniz neyin
yanıtlandığını görür; çağrılar [Headless](headless.md#proaktif-bir-mesajı-yanıtlama) sayfasındadır. Proaktif mesajı
sonradan değiştirmek ya da silmek bu metni değiştirmez. Oluşturma, değiştirme ve silme, metin olmadan
[denetim günlüğüne](operations.md#denetim-günlüğü) yazılır.
