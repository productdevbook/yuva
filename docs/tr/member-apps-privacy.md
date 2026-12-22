# Yuva uygulamalarında gizlilik

iOS ve Android için Yuva uygulamaları, giriş yaptığınız tek bir Yuva sunucusunun istemcileridir. İzleme
yoktur: analitik, çökme raporu ve reklam yoktur; o sunucudaki hesabınızın dışında bizde bir hesap açılmaz.

## Uygulamanın telefonunuzda sakladıkları

| Ne | Nerede ve ne kadar süre |
|---|---|
| Oturum token'ları ve bildirimlerinizi açan anahtar | iOS Anahtar Zinciri'nde yalnızca bu cihazda, ya da Android Keystore'daki bir anahtarla şifreli olarak. Çıkış yapana kadar. |
| Çalışma alanlarınız: sunucu adresi, çalışma alanı adı, adınız, e-posta adresiniz, rolünüz ve okunmamış sayısı | Uygulamanın özel depolamasında, çıkış yapana kadar. |
| Açtığınız konuşmalar (adlar, adresler ve iletilerle) ile ekibinizin adları, gelen kutuları, etiketleri ve hazır yanıtları | Uygulamanın özel depolamasında, en çok 30 gün. |
| Açtığınız dosyalar | Uygulamanın önbelleğinde, uygulama bir sonraki açılışına kadar. Ayarlardaki **Önbelleği temizle** bunları ve konuşmaları daha önce siler. |
| Henüz gönderilmemiş yanıtlar, notlar ve taslaklar, dosyalarıyla | Uygulamanın özel depolamasında; gönderilene, silinene ya da çıkış yapılana kadar. |

Bunların hiçbiri telefon yedeğine girmez. Çıkış yapmak bunları siler. Uygulamayı silmeden önce çıkış yapın:
iPhone oturumu, uygulama yeniden yüklenene kadar Anahtar Zinciri'nde tutabilir.

## Veriler nereye gider

| Kime | Ne |
|---|---|
| Yuva sunucunuz | Okuduğunuz ve yazdığınız her şey, girişiniz, cihazınızın adı ve bildirimler için push token'ı ile anahtarı ve seçtiğiniz fotoğraf dahil ayarlarda değiştirdikleriniz. Bu verilerden sunucuyu işleten sorumludur. |
| Bir push aktarıcısı, ardından Apple ya da Google | Bildirimler açıkken: push token'ı, uygulamanın kimliği ve yalnızca telefonunuzun okuyabileceği şekilde şifrelenmiş bildirim. Aktarıcı ayrıca sunucunun adresini, boyutu ve zamanı görür. |
| Google (Android) | Firebase Cloud Messaging telefona push adresini verir. Uygulama ona ancak bildirimlere izin verdikten sonra bağlanır. |
| Bir e-postayı gönderenler | Yalnızca **Görselleri yükle** dediğinizde: sunucuları e-postanın açıldığını öğrenir. |

Açtığınız bir bağlantı tarayıcınıza gider. Hiçbir şey satılmaz ya da reklam için paylaşılmaz.

## İzinler

| İzin | Neden |
|---|---|
| Bildirimler | Yeni iletileri haber vermek için. İsteğe bağlıdır. |
| Kamera (iOS) | Fotoğraf çekip eklemek için. Yalnızca siz bunu yaptığınızda istenir. |

Fotoğraflar ve dosyalar sistemin seçicisiyle seçilir; uygulama yalnızca seçtiklerinizi görür.

## Verilerinizi silme

Çıkış yapmak, uygulamanın o çalışma alanı için sakladıklarını kaldırır. Hesabınız ve iletileriniz
sunucudadır: uygulama ayarlarındaki **Hesabı sil** sunucunun hesap sayfasını açar, hesabı orada silersiniz; sunucuyu işletene de başvurabilirsiniz.

Ayrıntılar: [Üye uygulamaları](member-apps.md).
