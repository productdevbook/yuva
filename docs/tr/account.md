# Hesabınız ve bildirimleriniz

Hesabınız bir çalışma alanına değil size aittir: adınız, fotoğrafınız, saat diliminiz ve durumunuz üyesi olduğunuz
her çalışma alanında aynıdır. Bu rehber bunları, bildirim akışını ve çalışma alanlarına katılmayı, ayrılmayı ve
oturumları kapatmayı anlatır. Buradaki her şey paneldeki oturumunuzu ister, API anahtarı olmaz
(`403 member_session_required`); [tek oturum açma](sso.md) ile açılmış bir oturum hesabınızı değiştiremez ve
başka çalışma alanlarına erişemez (`403 sso_session_scope`).

## Profil ve avatar

`PATCH /v1/me` adınızı ve dilinizi değiştirir. `PUT /v1/me/avatar` fotoğrafınızı ayarlar: multipart olarak tek bir
`file` parçası gönderin; PNG, JPEG veya WebP, en fazla 2 MiB ve her kenarı en fazla 4.096 piksel. Yuva görüntüyü
ortadaki kareye kırpar ve 256 × 256 bir PNG olarak saklar; EXIF ve konum bilgisi silinir. Başka bir şey
`400 invalid_image`, daha büyük dosya `413 file_too_large` döner. Saatte 10 kez yükleyebilirsiniz (`Retry-After`
ile `429`). `DELETE /v1/me/avatar` fotoğrafı kaldırır.

Ekip arkadaşlarınız fotoğrafı panelde sizin ve `GET /v1/members` içindeki `avatar_url` ile görür. Müşteriler asla
görmez: widget ve müşteri API'si üye fotoğraflarını göstermez.

## Saat dilimi ve durum

| `PATCH /v1/me` alanı | Anlamı |
|---|---|
| `time_zone` | `Europe/Istanbul` gibi bir IANA adı. Sessiz saatler ve [rapor özetiniz](reports.md#7-özet-e-postası) bunu izler. |
| `availability` | `auto` veya `away`; bkz. [otomatik atama](assignment.md). |
| `availability_until` | `away` ile: ne zaman döneceğiniz, 1 dakikadan 30 güne kadar ileri bir zaman. `null`, siz değiştirene kadar uzakta demektir. O zaman gelince Yuva sizi elle yapmışsınız gibi `auto`ya alır ve bekleyen konuşmalar atama için sunulur. `auto` ayarlamak bunu siler. |

## Bildirimleri duraklatma ve sessiz saatler

`notifications_paused_until`, verdiğiniz zamana kadar (en fazla 7 gün ileri) her çalışma alanında anlık bildirimleri
ve bildirim e-postalarını durdurur; `null` devam ettirir. [Akış](#bildirim-akışı) yine yazılır, döndüğünüzde her şeyi
bulursunuz.

`quiet_hours` anlık bildirimleri tekrarlayan bir dönem için tutar. `days` (0 Pazar, 6 Cumartesi), saat diliminizde
`HH:MM` olarak `start` ve `end` verin; saat dilimi önce ya da aynı istekte ayarlanmış olmalıdır. `start`'tan önce
bir `end` ertesi güne sarkar: Cuma günü `22:00`–`08:00` Cumartesi sabahı biter ve bir dönem başladığı güne aittir.
Dönem içinde anlık bildirim gönderilmez; okunmamış bir bildirimi izleyen bildirim e-postası dönem bitene kadar
bekler. Kendi cihazlarınızdaki deneme bildirimi tutulmaz. `null` sessiz saatleri kaldırır.

## Bildirim akışı

Akış, zil simgesinin arkasındaki listedir: sizi ilgilendiren şeyler, en yeni önce; görebildiğiniz konuşmalar,
bültenler ve tartışmalardan. İçinde başkasının size atadığı bir konuşma, sizi anan bir not, bir iletmeye gelen
yanıt, aşılmış bir SLA hedefi, başarısız olan zamanlanmış bir mesaj, bir süzgecin size ilettiği posta,
[onayınızı bekleyen bir bülten](broadcasts.md#barındırılan-sunucularda-onay) ve [size atanmış bir fikirdeki](roadmap-board.md#bir-fikri-atama) bir
ileti vardır. Öğeler bildirim ayarlarınız ne olursa olsun 90 gün kalır.

Bir bülten öğesi bültenin `inbox_id` değerini ve `send_at` taşır: açık bir onay isteğinin istediği zaman, yoksa bültenin
zamanlandığı zaman (ikisi de yoksa bulunmaz).

Akışınız değiştiğinde (bir öğe gelir ya da erteden döner, ya da başka bir sekmeden veya cihazdan okunur, bitirilir, ertelenir
veya geri alınır) gerçek zamanlı bağlantı size boş `data` ile bir `feed.changed` olayı gönderir. Yalnızca siz alırsınız.
Saklanmaz, bu yüzden yeniden bağlanınca tekrar oynatılmaz ve `/v1/events` içinde yoktur: geldiğinde ve her yeniden bağlanmadan sonra
`GET /v1/me/feed` çağrısını yeniden yapın. Saklama işinin kaldırdığı öğeler olay göndermez.

| Çağrı | Ne yapar |
|---|---|
| `GET /v1/me/feed` | Bir sayfa öğe. `state` `inbox` (varsayılan), `snoozed` veya `done`; `inbox_id` ve `product_inbox_id` daraltır, `event` ve `unread` süzer. `total` aynı süzgeçler altında tüm sayfaları sayar, `unread` `inbox` içindeki okunmamışları. |
| `GET /v1/me/feed/counts` | Okunmamış, ertelenmiş ve tamamlanmış sayıları ile olay ve gelen kutusu başına okunmamışlar; tek çağrıda. |
| `POST /v1/me/feed/read` | Öğeleri okundu yapar. Bir konuşmayı öğenin ötesine kadar okumak da aynısını yapar. |
| `POST /v1/me/feed/snooze` | `ids` (1–100) öğesini `until` zamanına (1 dakikadan 366 güne kadar ileri) ya da `until_reply: true` ile kişi yeniden yazana kadar `snoozed`a alır; not uyandırmaz. İkisinden tam birini gönderin. |
| `POST /v1/me/feed/done` | `ids`, bir konuşmanın öğelerini (`conversation_id`) veya gelen kutusundaki her şeyi (`all`) tamamlandı yapar; `done: false` geri alır. |

Ertelenmiş öğe zamanı gelince bir dakika içinde okunmamış olarak, en üstte, `returned_at` ile gelen kutusuna döner.
Tamamlanmış bir öğeyi ertelemek onu tamamlananlardan çıkarır, ertelenmiş bir öğeyi tamamlamak beklemesini bitirir.
Yanıt beklemek yalnızca bir konuşmayla ilgili öğelerde çalışır.

## Davetler, ayrılma ve oturumlar

Kodla oturum açmak adresinize gelen her daveti kabul eder. Birini tek tek seçmek için:

| Çağrı | Ne yapar |
|---|---|
| `GET /v1/me/invites` | Adresinize gelen bekleyen, süresi dolmamış davetler: çalışma alanı adı, rol, sizi kimin davet ettiği ve süresinin ne zaman dolacağı. |
| `POST /v1/me/invites/{inviteId}/accept` | Davetin rolüyle katılır ve üyeliklerinizi döner. |
| `POST /v1/me/invites/{inviteId}/decline` | Daveti siler. `204`. |

Adresinize gelmemiş, süresi dolmuş, geri çekilmiş veya yanıtlanmış bir davet `404` döner.

`DELETE /v1/me/memberships/{workspaceId}` bir çalışma alanından ayrılır. Bir üyeyi çıkarmakla aynı işler:
özel taslaklarınız gider ve gövde, sahibi olduğunuz her kişisel posta kutusuna ne olacağını söyler
(`409 personal_mailbox` adını vermediklerinizi listeler). Tek sahip ayrılamaz: önce başka birini sahip yapın
(`409 last_owner`). `GET /v1/me` içindeki her üyelik `only_owner`, `inbox_count`, `member_count` ve okunmamış akış
öğelerinizi gösterir; böylece bir çalışma alanı seçici sormadan önce uyarabilir.

`GET /v1/me/sessions` nerelerde oturum açtığınızı listeler. `DELETE /v1/me/sessions/{sessionId}` birini anlık
bildirim abonelikleriyle birlikte kapatır; canlı güncellemeleri bir dakika içinde kapanır. Kullandığınız oturum
`409 current_session` döner: onun yerine çıkış yapın.

## Bir asistanı yalnızca taslak için bağlama

Bir [asistanı veya uygulamayı](mcp.md#oauth) onaylarken onu taslaklarla sınırlayabilirsiniz. Yalnızca taslak
bağlantısı her mesajı bir üyenin göndermesi için taslak olarak yazar; çalışma alanı [botlara](headless.md#botlar-gönderebilir)
ne izin verirse versin taslak gönderemez, posta iletemez, tartışmalara yazamaz, bülten zamanlayamaz veya
devam ettiremez, yanıt gönderen bir otomasyon kuralı kaydedemez. Reddedilen çağrılar `403 bot_sending_disabled`
döner ve MCP üzerinden gönderme araçları sunulmaz. `GET /v1/oauth/grants` her bağlantı için `drafts_only` gösterir;
aynı uygulamayı yeniden onaylamak ayarı değiştirir.

## Bir asistanı bazı ürünlerle sınırlama

Onay ekranında bir [asistanı veya uygulamayı](mcp.md#oauth) bazı ürünlerle de sınırlayabilirsiniz. Ekran, çalışma alanında gördüğünüz
gelen kutularını listeler (sahipler ve yöneticiler her paylaşılan gelen kutusunu, kişisel posta kutularından yalnızca kendilerininkini);
bağlantının kullanabileceklerini işaretleyin. Sınırlı bir bağlantı yalnızca bu gelen kutularını görür: REST API'de, olaylarda, gerçek zamanlıda
ve MCP'de, üstelik yalnızca siz de görmeye devam ettiğiniz sürece. Erişimini kaybettiğiniz ya da silinen bir gelen kutusu hemen düşer ve bütün
gelen kutuları kaybolmuş bir bağlantı hiçbir şey görmez. İşaretlemediyseniz kişisel posta kutunuzda hiçbir hakkı yoktur. Hiçbirini seçmemek
reddedilir (`400 validation_failed`); bağlantının sizin gördüklerinizi görmesi için sınırı hiç vermeyin.

Sınırlı bir bağlantı yönetici yetkilerini (`inboxes:manage`, `webhooks:manage`, `workspace:manage`, `migrations:manage`, `analytics:manage`,
`audit:read`, `integrations:manage`, `fields:manage`, `automations:manage`) taşıyamaz ve bir sahibin ya da yöneticinin yapabileceği çalışma
alanı çapındaki değişiklikleri yapamaz: kişi birleştirme ve silme, SLA ilkeleri, rapor hedefleri ve paylaşılan analiz bölümleri.
`GET /v1/oauth/grants` her sınırlı bağlantı için `inbox_ids` gösterir: sınırda kalan gelen kutuları (hepsi gittiyse boş); aynı uygulamayı
yeniden onaylamak kümeyi değiştirir.
