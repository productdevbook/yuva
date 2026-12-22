# Üye uygulamaları

Üyeler yerel iOS ve Android uygulamalarından yanıt verir. Bir uygulamanın nasıl giriş yaptığı ve neler
yapabildiği [Headless](headless.md#üye-uygulamaları) sayfasındadır. Bu sayfa anlık bildirimlerini anlatır.

## Aktarıcı neyi görür

Apple ve Google bir bildirimi yalnızca uygulamanın push kimlik bilgilerini elinde tutandan kabul eder;
bu yüzden bir sunucu kendi derlemediği bir uygulamaya bildirim gönderemez. Push aktarıcısı bu kimlik
bilgilerini tutar ve her Yuva sunucusunun bildirimlerini iletir.

Sunucu her bildirimi yalnızca kendisinde ve o tek cihazda bulunan bir anahtarla şifreler. Aktarıcı, Apple ve
Google onu okuyamaz: bildirimi telefon açar. O zamana kadar ya da açamadığında iPhone, uygulamanın sabit
bir metnini gösterir.

| Aktarıcının gördüğü | Hiç görmediği |
|---|---|
| Cihaz token'ı, platform ve uygulamanın kimliği | Kimin kime ne yazdığı |
| Gönderen sunucunun adresi ve aktarıcıdaki kimliği | Çalışma alanı, gelen kutusu ya da üye |
| Boyut, zaman, öncelik ve cihazlarla yerine yenisi geçebilen bildirimleri ayıran kimlikler | Bir cihazın anahtarı |

Veritabanı yoktur ve bunların hiçbirini saklamaz. Günlüğü, başarısız bir bildirimin sunucu kimliğini ve
nedenini yazar; cihaz token'ını ya da içeriği asla yazmaz.

## Aktarıcı çalıştırma

Kendi aktarıcınıza yalnızca kendi derlediğiniz bir uygulama için ihtiyacınız olur: bir aktarıcı yalnızca kimlik
bilgilerini taşıdığı uygulamalara gönderir. Sunucu imajının bir komutudur ve Postgres gerektirmez.

1. Sırrını üretin ve saklayın. Yeni bir sır, verilmiş bütün anahtarları geçersiz kılar; sunucuların yenisini
   istemesi gerekir.

   ```sh
   openssl rand -base64 32 > relay-secret
   ```

2. iOS için Apple geliştirici hesabınızda bir APNs anahtarı (`.p8`) oluşturun; anahtar kimliğini, ekip
   kimliğinizi ve uygulamanın paket kimliğini not edin. Android için uygulamanın Firebase projesinden bir hizmet
   hesabının JSON anahtarını indirin. İkisinden biri yeterlidir.

3. Başlatın. Değişkenler [Yapılandırma](configuration.md#push-aktarıcısı) sayfasındadır.

   ```sh
   docker run -d --name yuva-push-relay -p 127.0.0.1:8090:8080 \
     -e YUVA_RELAY_SECRET="$(cat relay-secret)" \
     -e YUVA_RELAY_APNS_KEY="$(cat AuthKey.p8)" \
     -e YUVA_RELAY_APNS_KEY_ID=ABC1234567 \
     -e YUVA_RELAY_APNS_TEAM_ID=DEF1234567 \
     -e YUVA_RELAY_APNS_BUNDLE_ID=com.example.inbox \
     -e YUVA_RELAY_FCM_SERVICE_ACCOUNT="$(cat service-account.json)" \
     -e YUVA_CLIENT_IP_HEADER=X-Forwarded-For \
     -e YUVA_TRUSTED_PROXIES=172.16.0.0/12 \
     ghcr.io/productdevbook/yuva:<version> push-relay
   ```

4. `https` sunan bir proxy'nin arkasına koyun. İstemcinin adresini taşıyan başlığı `YUVA_CLIENT_IP_HEADER`
   ile belirtin: o olmadan bütün sunucular tek adres sayılır ve birlikte günde yalnızca 10 anahtar alabilir.
   Adres bir port taşıyabilir; adres olmayan her değer ortak tek bir adres sayılır.

5. Denetleyin: `GET /healthz` `200` döner.

Tek süreç çalıştırın: sınırlar sürecin belleğinde sayılır. Yeniden başlatınca sıfırdan başlar.

### Sunucuyu aktarıcıya yönlendirme

Üyeleri uygulamanızı kullanan her Yuva sunucusunda aktarıcının adresini ayarlayın ve sunucuyu yeniden başlatın:

```sh
YUVA_PUSH_RELAY=https://push.example.com
```

Sunucu, anahtarını aktarıcıdan ilk bildirimle birlikte ister. Özel bir adresteki aktarıcı için
`YUVA_WEBHOOK_ALLOW_PRIVATE=true` da gerekir. Bir sunucu tüm üye uygulamaları için tek aktarıcı kullanır; sizinkini
kullandığı sürece mağazalardaki Yuva uygulamalarına o sunucudan bildirim gitmez.

### Çağrılar

| Çağrı | Ne yapar |
|---|---|
| `POST /v1/servers` | Gövdesi boştur. `201 {"server_id", "key"}`: bir sunucunun gönderirken kullandığı anahtar. |
| `POST /v1/push` | `Authorization: Bearer <key>` ve `{"platform": "ios"\|"android", "environment": "production"\|"sandbox", "app_id", "token", "device_id", "payload", "collapse_id"?, "urgency": "normal"\|"high", "ttl"}`. `payload` base64, `device_id` bir UUID, `ttl` saniyedir. Bir bildirim, aynı sunucunun aynı `collapse_id` değerini taşıyan öncekinin yerine geçer; başka bir sunucununkinin asla. Apple ya da Google aldığında `200 {}` döner. |

| Hata | Ne zaman |
|---|---|
| `400 validation_failed` | Bir alan eksik ya da yanlış; ayrıntı hangisi olduğunu söyler. |
| `401 invalid_key` | Anahtar bu aktarıcının değil. |
| `403 server_blocked` | Sunucunun kimliği `YUVA_RELAY_BLOCKED` içinde. |
| `410 token_gone` | Cihaz token'ı artık geçerli değil; cihazı unutun. |
| `413 payload_too_large` | `payload` 3500 karakterden uzun. |
| `422 app_not_served` | Aktarıcıda bu uygulamanın kimlik bilgileri yok. |
| `429 rate_limited` | Bir adresten (IPv6 /64) günde 10'dan fazla yeni anahtar, bir sunucudan dakikada 600 ya da günde 100.000'den fazla bildirim bir sunucudan bir cihaza dakikada 60'tan ya da bütün sunuculardan bir cihaza dakikada 240'tan fazlası. `Retry-After` kaç saniye bekleneceğini söyler. |
| `502 upstream_unavailable` | Apple ya da Google almadı. Nedeni aktarıcının günlüğündedir. |

### Bir sunucuyu engelleme

Günlükte görünen `server_id` değerini `YUVA_RELAY_BLOCKED` içine ekleyin ve aktarıcıyı yeniden başlatın.
