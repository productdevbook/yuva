# Yapılandırma

Yuva ayarlarını başlarken ortam değişkenlerinden okur. Hatalı bir değer, değişkenin adını veren bir
mesajla sunucuyu durdurur.

Çalışma alanı, gelen kutusu ya da kanal ayarları burada değil; panelde, API'de ve
[operatör komutlarında](operations.md#operatör-komutları) yapılır.

## Değer atama

1. Değişkeni `compose.yaml` dosyasının yanındaki `.env` dosyasına ekleyin:

   ```sh
   YUVA_CHAT_EMAIL_DELAY=10m
   ```

2. Sunucuyu yeniden başlatın:

   ```sh
   docker compose up -d
   ```

Boş bir değişken, `YUVA_METRICS_ADDR` dışında, atanmamış sayılır ve varsayılanı alır. Listeler
virgülle ayrılır. Boolean değerler `true`/`false`, `1`/`0` ve `t`/`f` kabul eder.

## Zorunlu

| Değişken | Anlamı |
|---|---|
| `YUVA_DATABASE_URL` | Postgres 16+ adresi, ör. `postgres://yuva:secret@db:5432/yuva?sslmode=disable`. |
| `YUVA_MASTER_KEY` | base64 ile 32 rastgele bayt (`openssl rand -base64 32`). Saklanan gizli bilgileri şifreler. Bkz. [Ana anahtar](install.md#ana-anahtar). |
| `YUVA_MASTER_KEY_PREVIOUS` | Ana anahtar döndürme sırasında emekli edilen anahtar: onunla mühürlenmiş değerler açılmaya devam eder. `yuva master-key check` geçip eski bağlantıların çalışmaz olması sorun olmadığında kaldırın ([Ana anahtarı döndürme](operations.md#ana-anahtarı-döndürme)). base64 ile 32 bayt değilse, `YUVA_MASTER_KEY` ile aynıysa ya da (yerel olmayan bir adreste) herkese açık geliştirme değeriyse başlangıçta reddedilir. |
| `YUVA_PUBLIC_URL` | Kişilerin ve uygulamaların kullandığı adres, ör. `https://support.example.com`, alan adının kökünde. Varsayılan `http://localhost:8080`, yalnızca yerel denemeler için. |

## Sunucu

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_LISTEN_ADDR` | `:8080` | Metrikler dışındaki her şey için HTTP adresi. |
| `YUVA_METRICS_ADDR` | `:9090` | Prometheus adresi (`GET /metrics`). Dışarı açmayın. `off` ya da boş değer kapatır. |
| `YUVA_CLIENT_IP_HEADER` | atanmamış | Vekil sunucunuzun istemci IP'sini yazdığı başlık, ör. `X-Real-IP`; hız sınırları için. `X-Forwarded-For` gibi bir listede, `YUVA_TRUSTED_PROXIES` içinde olmayan en sağdaki adres sayılır. |
| `YUVA_TRUSTED_PROXIES` | atanmamış | Vekil sunucularınızın adresleri ya da CIDR aralıkları, ör. `10.0.0.0/8`. Atanırsa istemci IP başlığı yalnızca onlardan okunur. Analitik toplayıcı ziyaretçinin `X-Forwarded-For` halkasını yalnızca bu adreslerden okur ve bunlardan biri olmayan en sağdaki girdiyi alır; atanmamışsa bağlanan adresi kullanır. |
| `YUVA_COOKIE_SECURE` | `YUVA_PUBLIC_URL` `https` ise `true` | Oturum çerezini `Secure` olarak işaretler. |
| `YUVA_LOCALE_COOKIE_DOMAIN` | ayarsız | `YUVA_PUBLIC_URL` adresinin alan adının içinde yer aldığı bir alan adı, ör. `https://app.example.com` için `example.com` (baştaki nokta yok sayılır). Panel bu alan adına bir `yuva_locale` çerezi yazar; böylece aynı alan adındaki bir site kişinin dilinde açılabilir. Böyle bir sitesi olmayan paneller için ayarsız bırakın. Alan adı sunucunun adresini kapsamıyorsa sunucu başlamaz. |
| `YUVA_MCP` | `on` | `off`, MCP uç noktası `/mcp`'yi kapatır (`404` döner). OAuth açık kalır. |
| `YUVA_PANEL` | `on` | `off`, panelin ve OAuth onay sayfasının sunulmasını durdurur; API anahtarları çalışmaya devam eder. |
| `YUVA_MEMBER_APPS` | `on` | Üyeler Yuva'nın kendi iOS ve Android uygulamalarıyla giriş yapabilir; başka bir ayar gerekmez. Telefondaki başka bir uygulama kendini Yuva'nınki gibi gösterebileceği için onay sayfası hangi cihazın istediğini gösterir ve yalnızca az önce başlattığınız bir girişe devam etmeniz için uyarır. `off`: giriş yapamazlar, önceden giriş yapmış olanlar `403 member_apps_disabled` alır. Onayı panel istediği için panel de açık olmalıdır. Bkz. [Üye uygulamaları](headless.md#üye-uygulamaları). |
| `YUVA_PUSH_RELAY` | `https://push.useyuva.com` | Yuva'nın iOS ve Android uygulamalarının bildirimlerini Apple ve Google'a ileten aktarıcı. Bildirim metni bu sunucudan çıkmadan önce yalnızca o cihaz için şifrelenir; aktarıcı cihazın push token'ını ve uygulamayı görür, metni asla görmez. Bir üye uygulaması cihazını kaydedene ve gönderilecek bir bildirim olana kadar hiçbir yere bağlanılmaz. Bir `https` URL'si başka bir aktarıcı kullanır; özel bir adres yalnızca `YUVA_WEBHOOK_ALLOW_PRIVATE=true` ile kabul edilir. `off`: uygulamalara push gitmez. [Web Push](#web-push) anahtarları olmadan da çalışır. |
| `YUVA_PANEL_ANALYTICS_KEY` | boş | Bu sunucuda, alan adı panelinki olan bir [Analitik](analytics.md) web sitesinin herkese açık anahtarı (`yuva_ak_…`). Panel kendi ekranlarını orada sayar; kayıt kimlikleri `:id` olarak gider (`/conversations/:id`), hiçbir konuşma ya da kişi kimliği gönderilmez. |
| `YUVA_OAUTH_FIRST_PARTY_CLIENTS` | atanmamış | Yuva'nın yerleşik gelen iOS ve Android uygulamalarının yanında, kendi üye uygulamalarınız olan OAuth `client_id`'leri; virgül ya da boşlukla ayrılır (meta veri belgesiyle kaydolan uygulamalar için `https` adresi). Yalnızca üye uygulamaları tüm API'yi isteyebilir ve [Botlar gönderebilir](headless.md#botlar-gönderebilir) ne derse desin üye olarak gönderebilir; diğer her istemci bir asistandır. Tam eşleşir. Atanmamışsa yalnızca yerleşik uygulamalar üye uygulamasıdır. |
| `YUVA_WIDGET` | `on` | `off`, `/yuva.js`, `/yuva-chat.js`, `/yuva-docs.js` ve `/yuva-analytics.js` dosyalarının sunulmasını durdurur; `/client/v1` kalır. |

## Giriş ve geçiş anahtarları

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_WEBAUTHN_RP_ID` | `YUVA_PUBLIC_URL` alan adı | Geçiş anahtarı relying party id'si. Değiştirmek mevcut geçiş anahtarlarını kullanılamaz yapar. |
| `YUVA_WEBAUTHN_RP_NAME` | `Yuva` | Tarayıcıların yeni geçiş anahtarı için gösterdiği ad. |
| `YUVA_WEBAUTHN_ORIGINS` | `YUVA_PUBLIC_URL` origin'i | Geçiş anahtarları ve panelin gerçek zamanlı soketi için izin verilen origin'ler. |
| `YUVA_SIGNUP` | `invite` | `invite`: giriş kodu yalnızca mevcut kişilere ve davet edilmiş adreslere gider; çalışma alanları `yuva bootstrap` ile açılır. `open`: herkes kodla giriş yapıp panelde çalışma alanı oluşturabilir. |
| `YUVA_SIGNUP_WORKSPACES_PER_PERSON` | `3` | `open` kayıtta bir kişinin oluşturup silmediği çalışma alanı sayısı; fazlası `403` alır. |
| `YUVA_SIGNUP_WORKSPACES_PER_IP` | `5` | `open` kayıtta bir IP adresinden (IPv6 /64) 24 saatte oluşturulan çalışma alanı sayısı; fazlası `429` alır. |
| `YUVA_SIGNUP_BLOCKED_DOMAINS` | boş | `open` kayıtta, kişisi ve daveti olmayan adresler için giriş kodu gönderilmeyecek alan adları, virgülle ayrılmış (alt alan adları dahil); yerleşik tek kullanımlık e-posta alan adları listesine ek olarak çalışır. E-posta sunucusu olmayan alan adları (MX kaydı yok ya da null MX) da reddedilir. Reddedilen adres aynı `202` yanıtını alır ve e-posta gitmez. |
| `YUVA_OPERATOR_EMAIL` | boş | Yeni biri kodla kaydolduğunda (okuyucular ayrıca işaretlenir) ya da çalışma alanı oluşturduğunda e-posta alan adresler, virgülle ayrılmış: adres, çalışma alanı adı, zaman ve ülke (Cloudflare arkasında, `YUVA_CLIENT_IP_HEADER=CF-Connecting-IP` ile) ya da IP adresi. En fazla 5 dakikada bir e-posta gider, öncekinden bu yana olanların hepsini listeler. İngilizce, sunucunun SMTP'si üzerinden. Aynı e-posta bülten [onay isteklerini, askıya almaları ve otomatik duraklatmaları](operations.md#barındırılan-sunucuda-bültenler) de listeler. Boş ise kapalı. |

## Sunucu e-postası

Giriş kodları, davetler ve bildirimler. E-posta kanallarının [kendi SMTP'si](email.md#giden-smtp)
vardır.

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_SMTP_HOST` | atanmamış | SMTP sunucusu. Atanmamışsa e-posta gönderilmez: giriş kodları, adresi yalnızca alan adına indirilmiş tek bir satır olarak loga yazılır; diğer e-postalar yalnızca alıcının alan adı ve boyutlarıyla ([`YUVA_MAIL_LOG`](#sunucu-e-postası)). |
| `YUVA_SMTP_PORT` | `tls` ile `465`, yoksa `587` | SMTP portu. |
| `YUVA_SMTP_TLS` | `starttls` | `starttls`, `tls` (doğrudan TLS) ya da `none`. |
| `YUVA_SMTP_USERNAME` | atanmamış | SMTP kullanıcı adı. |
| `YUVA_SMTP_PASSWORD` | atanmamış | SMTP parolası. |
| `YUVA_SMTP_FROM` | atanmamış | Gönderen, ör. `Yuva <yuva@example.com>`. `YUVA_SMTP_HOST` ile birlikte zorunlu. |
| `YUVA_MAIL_LOG` | `redacted` | `YUVA_SMTP_HOST` atanmadığı için gönderilmeyen e-postalardan logda ne görüneceği. `redacted`: alıcının alan adı, boyutlar ve giriş kodu satırı. `full`: her e-postanın alıcısı, konusu ve metni. `YUVA_PUBLIC_URL` bir localhost ya da loopback adresi değilse sunucu `full` ile başlamayı reddeder; yalnızca kendi makinenizde kullanın. |
| `YUVA_SMTP_ALLOW_PRIVATE` | `false` | E-posta kanallarının loopback ve özel ağ adreslerindeki SMTP sunucularını (ör. Mailpit) kullanmasına izin verir. |

## Ekler ve depolama

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_STORAGE` | `local` | `local` (bir dizin) ya da `s3` (S3, R2, MinIO, …). |
| `YUVA_STORAGE_DIR` | `data/attachments` | `local` için dizin; Docker imajında `/data/attachments`. |
| `YUVA_S3_ENDPOINT` | atanmamış | Uç nokta adresi, ör. `https://s3.eu-central-1.amazonaws.com`. |
| `YUVA_S3_REGION` | `auto` | Bölge. |
| `YUVA_S3_BUCKET` | atanmamış | Bucket. |
| `YUVA_S3_ACCESS_KEY_ID` | atanmamış | Erişim anahtarı id'si. |
| `YUVA_S3_SECRET_ACCESS_KEY` | atanmamış | Gizli erişim anahtarı. |
| `YUVA_S3_PATH_STYLE` | `false` | Path-style adresler; MinIO genelde bunu ister. |
| `YUVA_ATTACHMENT_MAX_BYTES` | `26214400` (25 MiB) | Bayt cinsinden en büyük ek boyutu. |
| `YUVA_ATTACHMENT_TYPES` | aşağıda | İzin verilen içerik türleri; `image/*` gibi joker karakterler çalışır. |
| `YUVA_EMAIL_IMAGES_MAX_BYTES` | `524288000` (500 MiB) | Bir çalışma alanının [e-posta tasarımı](designs.md) görsellerinin bayt cinsinden toplam boyutu; `0` sınırsız demektir. Aşan yüklemeler reddedilir (`409 image_quota`). |

Varsayılan türler: `image/png,image/jpeg,image/gif,image/webp,image/heic,application/pdf,text/plain,text/csv,text/calendar,application/zip,application/json,video/mp4,video/quicktime,audio/mpeg,audio/mp4`.

Bu iki ayar sunucunun sınırlarıdır. Bir kanal bunları daraltabilir, asla genişletemez:
`POST /v1/inboxes/{inboxId}/channels` veya `PATCH /v1/channels/{channelId}` isteğinde `attachments` içinde
`max_bytes` (bayt cinsinden boyut) ve `types` (`application/pdf` gibi içerik türleri, bir aile için `image/*`)
gönderin. Sunucununkinden büyük bir boyut ya da sunucunun hiç izin vermediği bir tür `400 validation_failed` ile
reddedilir; `null` kanalı yeniden sunucuyu izlemeye döndürür. Geçerli olan her zaman daha küçük boyut ve iki
listenin de izin verdiği türlerdir (yalnızca `image/png` listeleyen bir sunucuda `image/*`, `image/png`'ye izin
verir); bu yüzden sunucunun sınırını sonradan düşürmek yine de geçerli olur. Kanaldaki `attachments` kendi
değerlerinizi ve geçerli `effective_max_bytes` ile `effective_types` değerlerini gösterir; geçerli tür yoksa hiçbir
dosya kabul edilmez. Sınırlar ekibinizin dosyaları, web widget'ı ve mobil SDK'lar, geri bildirim ekran görüntüleri
ve gelen e-posta için geçerlidir. [Yuva'ya taşıma](migrate.md) hiçbir kanala ait değildir ve sunucunun sınırlarını korur.

## Gelen e-posta

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_INGRESS_SECRET` | atanmamış | `/ingress/email` isteklerini imzalar; Email Worker aynı değeri kullanır. Atanmamışsa bu uç nokta tüm e-postaları reddeder. |
| `YUVA_INGRESS_ACCEPT_V1` | `false` | Eski bir Email Worker'ı yeniden deploy edene kadar eski `v1` imzasını da kabul eder. |
| `YUVA_INGRESS_ACCEPT_V2` | `false` | Eski `v2` imzasını da kabul eder; bu imzada e-posta doğrulanmadan önce okunur (GHSA-jfvx-vc82-56f7 duyurusu). Yalnızca `v3` imzasından eski bir Email Worker hâlâ deploy edilmişken `true` yapın; yeniden deploy edince tekrar kapatın. |
| `YUVA_INGRESS_AUTHSERV_ID` | atanmamış | E-postayı alan sunucunuzun authserv-id'si, ör. `mx.cloudflare.net`. DMARC sonuçlarının kullanılması için gerekir; yoksa her gelen ileti DMARC `unknown` ile saklanır, bir göndericiye karşılama, kural yanıtı ya da değerlendirme isteği e-postalanmaz ve sunucu açılışta uyarı verir. |
| `YUVA_INGRESS_SPAM_HEADER` | atanmamış | E-postayı alan sunucunuzun kendi filtresinin spam saydığı e-postaya eklediği başlık ve değer, `Ad: değer` biçiminde, ör. `X-SES-Spam-Verdict: FAIL`; büyük/küçük harf fark etmez. Böyle bir e-postanın başlattığı yeni konuşma, göndericinin spam olmayan bir konuşması yoksa Spam'e gider. Başka biçimde bir değerle sunucu başlamaz. |
| `YUVA_INGRESS_MAX_CONCURRENT` | `8` | `/ingress/email`'in süreç başına aynı anda işlediği mesaj sayısı; fazlası `503` alır. |
| `YUVA_SES_TOPIC_ARNS` | atanmamış | `/ingress/ses`'in SES geri dönme (bounce) ve şikâyet bildirimlerini kabul ettiği SNS topic ARN'leri. |
| `YUVA_SES_REGION` | atanmamış | Yuva'nın [tenant](operations.md#barındırılan-sunucuda-amazon-ses-tenantları)'larını yönettiği Amazon SES bölgesi, örn. `eu-west-1`. Başka bir bölgede SES üzerinden gönderen kanallar yalıtılmaz. Sonraki üçüyle birlikte ayarlayın ya da hiçbirini ayarlamayın. |
| `YUVA_SES_ACCESS_KEY_ID` | atanmamış | Tenant politikasına sahip bir IAM kullanıcısının erişim anahtarı. |
| `YUVA_SES_SECRET_ACCESS_KEY` | atanmamış | Gizli anahtarı. |
| `YUVA_SES_CONFIGURATION_SET` | atanmamış | Yuva'nın her tenant ile ilişkilendirdiği ve `X-SES-CONFIGURATION-SET` içinde adını yazdığı configuration set. 1 ila 64 harf, rakam, `-` veya `_`. |
| `YUVA_SES_TENANT_PREFIX` | `yuva-` | Yuva'nın oluşturduğu her tenant adının başlangıcı; en fazla 32 harf, rakam, `-` veya `_`. IAM politikası yalnızca bu önekle başlayan tenant'lara izin verir. |
| `YUVA_EMAIL_SENDER_HOURLY_CAP` | `500` | Bir göndericinin bir çalışma alanına saatte gönderebileceği e-posta sayısı; fazlası reddedilir (`429`). DMARC'tan geçen e-posta ile diğerleri ayrı sayılır; böylece bir müşterinin adına sahte e-posta, gerçek e-postasının sınırını tüketemez. |

## Yuva'ya taşıma

[Bir posta kutusunu Yuva'ya taşımak](migrate.md) için. Çalışma alanını sınırlayan ayarlar barındırılan
sunucular içindir; birini aşan bir istek adı belirtilerek `422 hosted_limit` ile reddedilir.

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_FORWARDING_DOMAIN` | ayarsız | `forward.example.com` gibi, e-postalarını kanalların alan adları gibi Yuva'ya yönelttiğiniz bir alan adı ([Gelen e-posta](email.md#gelen-e-posta)). O zaman her e-posta kanalının bu alan adında bir [yönlendirme adresi](email.md#yönlendirme-adresi) `<belirteç>@` olur. Ayarsızsa yönlendirme adresi yoktur ve posta kutusu taşıma e-postaları yalnızca MX ile geçirir. |
| `YUVA_MIGRATION_SOURCES` | yapılmış olan hepsi | Ekiplerin taşıyabileceği kaynakların virgülle ayrılmış listesi: `imap`, `file`, `zendesk`, `helpscout`, `chatwoot`, `front`, `freshdesk`, `intercom`, `crisp`. Şimdilik IMAP üzerinden posta kutuları ve dışa aktarım dosyaları yapılmıştır. Boşsa taşıma kapalıdır. |
| `YUVA_MIGRATION_WORKERS` | `2` | İşlem başına aynı anda kopyalanan taşıma sayısı; `0` bu işlemde hiç çalıştırmaz. |
| `YUVA_MIGRATION_MAX_ACTIVE` | `0` | Bir çalışma alanının aynı anda taradığı, kopyaladığı ya da eşitlediği en fazla taşıma sayısı; `0` sınırsız. |
| `YUVA_MIGRATION_MAX_BYTES` | `0` | Bir çalışma alanının ayda aktarabileceği en fazla bayt; `0` sınırsız. |
| `YUVA_MIGRATION_MAX_MESSAGE_BYTES` | `52428800` (50 MiB) | Aktarılan en büyük mesaj; daha büyükleri atlanır. |
| `YUVA_MIGRATION_UPLOAD_MAX_BYTES` | `21474836480` (20 GiB) | Bir taşımanın kabul ettiği en büyük [dışa aktarım dosyası](migrate-files.md); daha büyüğü `422 hosted_limit` ile reddedilir. `0` dosya içe aktarımını kapatır. |
| `YUVA_MIGRATION_SYNC_MAX_DAYS` | `30` | Bir taşımanın kopyadan sonra eski posta kutusunu okumaya devam ettiği gün sayısı; sonra durur ve erişim bilgileri silinir. 1 ile 365 arası. |
| `YUVA_MIGRATION_AUDIT_DAYS` | `365` | Bir taşımanın etkinliğinin bittikten sonra saklandığı gün sayısı. 1 ile 36500 arası. |
| `YUVA_MICROSOFT_CLIENT_ID`, `YUVA_MICROSOFT_CLIENT_SECRET` | ayarsız | "Microsoft ile oturum aç" için sunucunun kendi Microsoft Entra uygulaması ([nasıl kaydedilir](migrate-operators.md#microsoft-uygulamasını-kaydetme)). İkisini birlikte ayarlayın ya da hiçbirini. Ayarsızsa ekip, Bağla adımında kendi uygulamasını kaydeder; Outlook.com ve Microsoft 365 yalnızca sunucunun [`YUVA_PUBLIC_URL`](#sunucu) değeri bir HTTPS adresiyse (ya da `localhost` ise) sunulur, çünkü Microsoft yalnızca onu yönlendirme URL'si olarak kabul eder. |
| `YUVA_MICROSOFT_TENANT` | `common` | Sunucunun Microsoft uygulamasının yetkilisi: her iş, okul ya da kişisel hesabı kabul eden bir uygulama için `common`; bunlarla sınırlı bir uygulama için `organizations`, `consumers`, bir kiracı kimliği ya da doğrulanmış bir alan adı. |
| `YUVA_AUDIT_DAYS` | `365` | Bir çalışma alanının [denetim günlüğü](operations.md#denetim-günlüğü) kayıtlarının saklandığı gün sayısı; saatlik saklama işi daha eskilerini siler. 1 ile 36500 arası. Çalışma alanının `retention_days` değeri bunu etkilemez. |
| `YUVA_MIGRATION_ALLOW_PRIVATE` | `false` | Taşımanın özel ya da yerel ağdaki e-posta sunucularına da bağlanmasına izin verir (geliştirme, kendi ağınızdaki sunucular). |

## Bültenler

[Bülten gönderme](broadcasts.md). Listeler ve formları, bu ayarlar ne derse desin çalışır.

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_BROADCASTS` | `YUVA_SIGNUP=open` ise `approval`, değilse `on` | `on`: her çalışma alanı gönderir. `approval`: kayıt yoluyla oluşturulan bir çalışma alanı, operatör onaylayana kadar gönderemez ve her çalışma alanı bir [ısınma sınırına](broadcasts.md#barındırılan-sunucularda-onay) tabidir. `off`: bülten oluşturmak, değiştirmek ve göndermek `403 broadcasts_disabled` yanıtı verir. |
| `YUVA_BROADCAST_WORKERS` | `2` | Bir sürecin aynı anda çalıştırdığı bülten gönderim işleri; her biri bir gönderen kanal içindir. Destek yanıtlarının kendi kuyruğu vardır ve yavaşlamaz. En az 1. |
| `YUVA_BROADCAST_DAILY_RECIPIENTS` | `0` (sınır yok) | Bir çalışma alanının bültenlerinin UTC günü başına en fazla kaç alıcısı olabileceği. Sınıra ulaşan gönderim ertesi gün devam eder. Operatör çalışma alanı başına daha küçük bir sınır koyabilir ([Operasyon](operations.md#barındırılan-sunucuda-bültenler)). |
| `YUVA_IMPORT_MAX_ROWS` | `100000` | [Abone içe aktarırken](importing.md) bir CSV dosyasının sahip olabileceği en çok veri satırı. 1 ile 100000 arası; daha yüksek bir değer sunucunun başlamasını engeller. Bu değeri aşan dosya başarısız olur ve hiçbir şey eklenmez. |
| `YUVA_MAIL_LINK_URL` | `YUVA_PUBLIC_URL` | Liste ve bülten e-postalarındaki abonelikten çıkma, onay, tıklama ve görsel bağlantılarının işaret ettiği kaynak (şema ve alan adı, yol yok), örn. `https://links.example.com`. Bu sunucuya ulaşmalıdır. O alan adı yalnızca bu bağlantılara (`/m/`, `/s/`, `/c/`, `/i/`) yanıt verir, geri kalan her şey için `404` döner; panel ve API ana alan adınızda kalır. |

## Durum sayfaları

[Durum sayfaları](status-pages.md).

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_STATUS_URL` | atanmamış | Herkese açık durum sayfalarının sunulduğu kaynak, ör. `https://status.example.com` (yol yok). Bu sunucuya ulaşmalı ve `YUVA_PUBLIC_URL` alan adından farklı olmalıdır. Sayfalar o zaman `<kaynak>/{slug}` adresindedir ve `<YUVA_PUBLIC_URL>/status/{slug}` oraya yönlenir. Atanmamışsa sayfalar `<YUVA_PUBLIC_URL>/status/{slug}` adresindedir. |
| `YUVA_STATUS_HOME` | `on` | `off`, `YUVA_STATUS_URL` kaynağının kökündeki ana sayfayı (ve `/tr/` gibi dil yollarını, `robots.txt` ile `sitemap.xml` dosyasını) kapatır; kök o zaman düz bir `404` sayfası döner. Kendi alan adları etkilenmez. `YUVA_STATUS_URL` gerekir. |
| `YUVA_STATUS_HOME_PAGE` | atanmamış | Ana sayfanın canlı kart olarak gösterdiği yayımlanmış durum sayfasının slug'ı (durum, ilk beş bileşen, 60 günlük şeritler). Atanmamışsa ya da sayfa yayından kalkmışsa kart gösterilmez. Giriş ve oluşturma bağlantıları `YUVA_PUBLIC_URL` adresine gider. |
| `YUVA_STATUS_MONITORS` | `20` | Bir çalışma alanının en fazla kaç monitörü olabileceği; `0` sınırsız. Aşılırsa monitör oluşturma `403 status_monitor_limit` döner. |
| `YUVA_STATUS_MIN_INTERVAL` | `60`, `YUVA_SIGNUP=open` ise `300` | http ve tcp monitörlerinin en kısa kontrol aralığı, saniye olarak (`60` ile `86400` arası). Sunucu bu aralığın dışındaki bir değerle başlamaz. |
| `YUVA_STATUS_CANARY_URLS` | yerleşik ikisi (`https://www.google.com/generate_204`, `https://www.cloudflare.com/cdn-cgi/trace`) | Sunucunun kendi ağ sorununu müşterilerinin sorunundan ayırmak için istek attığı, virgülle ayrılmış http veya https adresleri. Biri yanıt verdikten hemen sonra hepsi başarısız olursa, o turun başarısız kontrolleri kesinti sayılmaz, atılır. Bu sunucunun erişebildiği adresleri verin; korumayı kapatmak için `off`. |
| `YUVA_STATUS_NOTICES` | `on` | `off` abonelik formunu gizler (`404` döner) ve hiçbir bildirim göndermez. |
| `YUVA_STATUS_NOTICES_DAILY` | `YUVA_SIGNUP=open` ise `5000`, değilse `0` | Bir çalışma alanının UTC günü başına gönderdiği en fazla bildirim e-postası; `0` sınırsız. Aşan kısım ertesi güne kalır. |
| `YUVA_STATUS_MAX_SUBSCRIBERS` | `YUVA_SIGNUP=open` ise `10000`, değilse `0` | Bir sayfanın alabileceği en fazla abone adresi; `0` sınırsız. Sınırda form, sayfanın yeni abone almadığını söyler. |
| `YUVA_STATUS_DOMAINS` | `ask` | Durum sayfalarının, yardım merkezlerinin, yol haritası panolarının ve değişiklik günlüklerinin kendi alan adları (`status.example.com`, `help.example.com`). `ask`: TLS proxy'niz sertifikayı istek anında verir ve önce `GET /status-domains/check?domain=` sorar (doğrulanmış alan adı için `200`, değilse `404`); Caddy örneği `deploy/caddy/Caddyfile` içinde. `cloudflare`: sunucu her doğrulanmış alan adını Cloudflare for SaaS özel ana makine adı olarak kaydeder (HTTP doğrulaması) ve alan adı kaldırılınca ya da kapanınca siler; `YUVA_CLOUDFLARE_ZONE_ID` ve `YUVA_CLOUDFLARE_API_TOKEN` gerekir. `off`: kendi alan adı yok. |
| `YUVA_STATUS_CNAME` | `YUVA_PUBLIC_URL` adresinin ana makinesi | Kendi alan adlarının CNAME kaydının gösterdiği ana makine. `cloudflare` kipinde bölgenin yedek kaynağına giden bir ana makine. |
| `YUVA_STATUS_DOMAIN_LIMIT` | `YUVA_SIGNUP=open` ise `1`, değilse `0` | Bir çalışma alanında kendi alan adı olan (kapanmamış) en fazla durum sayfası, yardım merkezi, yol haritası panosu ve değişiklik günlüğü, hepsi birlikte sayılır; `0` sınırsız. Aşılırsa alan adı vermek `403 status_domain_limit` döner. |
| `YUVA_CLOUDFLARE_ZONE_ID` | atanmamış | `YUVA_STATUS_DOMAINS=cloudflare` için, özel ana makine adlarının tutulduğu Cloudflare bölgesi. |
| `YUVA_CLOUDFLARE_API_TOKEN` | atanmamış | `YUVA_STATUS_DOMAINS=cloudflare` için, bölgede *SSL and Certificates: Edit* izni olan bir Cloudflare API anahtarı. |

## Yardım merkezi

[Yardım merkezleri](help-center.md).

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_HELP` | `on` | `off` yardım merkezlerini kaldırır: uç noktaları ve herkese açık sayfaları `404` verir, widget'ta Yardım uygulaması görünmez. |
| `YUVA_HELP_URL` | atanmamış | Herkese açık yardım merkezlerinin sunulduğu origin, örneğin `https://help.example.com` (şema ve host, yol yok). Bu sunucuya ulaşmalı ve `YUVA_PUBLIC_URL`'den farklı olmalıdır. Merkezler bu durumda `<origin>/{slug}` adresindedir. Atanmamışsa `<YUVA_PUBLIC_URL>/help/{slug}` adresindedir. |
| `YUVA_HELP_MAX_ARTICLES` | `YUVA_SIGNUP=open` ise `500`, değilse `0` | Bir çalışma alanının en fazla kaç yardım makalesi olabileceği; `0` sınırsız. Aşılırsa makale oluşturmak `422 hosted_limit` verir. |

## Yol haritası panosu

[Yol haritası panoları](roadmap-board.md).

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_ROADMAP` | `on` | `off` yol haritası panolarını kaldırır: uç noktaları ve herkese açık sayfaları `404` verir, widget'ta Yol haritası uygulaması görünmez. |
| `YUVA_ROADMAP_MAX_IDEAS` | `YUVA_SIGNUP=open` ise `2000`, değilse `0` | Bir çalışma alanının en fazla kaç fikri olabileceği; `0` sınırsız. Aşılırsa fikir başlatmak `422 hosted_limit` verir. |

## Yenilikler

[Yenilikler değişiklik günlükleri](whats-new.md).

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_WHATS_NEW` | `on` | `off` Yenilikler'i kaldırır: uç noktaları ve herkese açık sayfaları `404` verir ve widget'ta Yenilikler uygulaması görünmez. |
| `YUVA_CHANGELOG_MAX_ENTRIES` | `YUVA_SIGNUP=open` iken `1000`, değilse `0` | Bir çalışma alanının sahip olabileceği en fazla Yenilikler kaydı; `0` sınırsız demektir. Bunun ötesinde kayıt oluşturmak `422 hosted_limit` verir. |

## Analitik

[Web sitelerinizi sayma](analytics.md).

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_ANALYTICS` | `on` | `off` analitiği kaldırır: uç noktaları, toplama uç noktası ve `/yuva-analytics.js` `404` döner. |
| `YUVA_ANALYTICS_BUFFER` | `50000` | Bir sürecin yazmadan önce bellekte tuttuğu olay sayısı (saniyede bir yazılır). Dolu bir arabellek `503` döner. En az 100. |
| `YUVA_ANALYTICS_VISIT_CACHE` | `200000` | Bir sürecin sürmekte olan ziyaretleri yenilerinden ayırmak için bellekte tuttuğu ziyaret sayısı. En az 1000. |
| `YUVA_ANALYTICS_SALT_GRACE` | `2h` | Bir günün tuzunun, geç gelen olaylar için gün bittikten sonra ne kadar yaşadığı. En çok `6h`. |
| `YUVA_ANALYTICS_MONTHLY_EVENTS` | `1000000` | Bir çalışma alanının UTC ayı başına sayabileceği olay; fazlası ay bitene kadar atılır. `0` sınırsız demektir ve ayarlandığında sunucu açılışta uyarı verir. [`yuva workspace analytics-limit`](operations.md#operatör-komutları) bunu çalışma alanı başına değiştirir. |
| `YUVA_ANALYTICS_PROPERTY_EVENTS_PER_MINUTE` | `60000` | Bir web sitesinin dakikada gönderebileceği olay; fazlası atılır. |
| `YUVA_ANALYTICS_PROPERTIES_PER_WORKSPACE` | `50` | Bir çalışma alanının sahip olabileceği web sitesi; fazlası reddedilir (`403 property_limit`). |
| `YUVA_ANALYTICS_RAW_DAYS` | `90` | Ayrıntılı ziyaret ve olayların saklandığı gün sayısı, 7 ile 400 arası. Daha eski günlerde yalnızca günlük toplamlar kalır. |
| `YUVA_ANALYTICS_WORKERS` | `2` | Bir sürecin aynı anda çalıştırdığı analitik işleri (günlük toplamlar, temizlik); `0` bu süreçte hiç çalıştırmaz. |
| `YUVA_ANALYTICS_ROLLUP_TOP` | `1000` | Bir günün toplamlarında her dökümde tutulan değer sayısı; kalanı `(other)` olarak toplanır. 10 ile 100000 arası. |
| `YUVA_GEOIP` | `dbip` | Konumların nereden geldiği. `dbip`: sunucunun her ay indirdiği ücretsiz DB-IP Lite şehir veritabanı. `file`: kendi MMDB şehir veritabanınız. `off`: konum veritabanı yok. |
| `YUVA_GEOIP_DIR` | `data/geoip` | İndirilen `dbip` veritabanının dizini. Yeniden başlatmalarda kalan bir birime koyun; compose kurulumunda örneğin `/data/geoip`. |
| `YUVA_GEOIP_FILE` | atanmamış | MMDB dosyasının yolu; `YUVA_GEOIP=file` ile zorunlu. |

`dbip` ile veritabanı [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) lisanslıdır ve sunucunuz
konumların gösterildiği her yerde ona atıf yapmalıdır. Panel bunu yapar (“IP Geolocation by DB-IP”,
`https://db-ip.com` bağlantısıyla); rakamları başka bir yerde gösterirseniz orada da belirtin. Metin ve
bağlantı, `GET /v1/analytics/properties/{propertyId}/health` yanıtının `geoip.attribution` ve
`geoip.attribution_url` alanlarındadır.

Komutlar, [Operatör komutları](operations.md#operatör-komutları) bölümündeki gibi çalıştırılır:

| Komut | Ne yapar |
|---|---|
| `analytics property create --workspace <ws> --name <name> --domain <host>... [--inbox <id\|slug>] [--platform web\|ios\|android]... [--timezone <zone>]` | Bir web sitesi oluşturur, kimliğini ve genel anahtarını sekmeyle ayırarak yazdırır. |
| `analytics property list --workspace <ws>` | Web sitelerini anahtarları, alan adları ve bugünkü ziyaretçileriyle, ayrıca ayın olaylarını sınırıyla birlikte listeler. |
| `analytics geoip-update` | Bu ayın DB-IP Lite veritabanını, orada değilse `YUVA_GEOIP_DIR` içine indirir ve verilmesi gereken atfı yazdırır. `file` ile dosyanızı denetler. |
| `workspace analytics-limit --workspace <ws> <events\|0>` | Çalışma alanının aylık olay sayısını belirler; `0` sınırı kaldırır. |

## Sohbet

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_CHAT_EMAIL_DELAY` | `5m` | Sohbetten ayrılmış bir kişiye, okunmamış bir yanıtın ne kadar süre sonra e-postayla gönderileceği. En az `1s`. |
| `YUVA_DISCUSSION_EMAIL_DELAY` | `10m` | Bir takipçiye ve tartışma başlığına bu sürede en çok bir e-posta gider; yeni yanıtları ve kabul edilen yanıtı listeler. En az `1s`. |
| `YUVA_ANONYMOUS_CONTACTS_PER_HOUR` | `20` | IP adresi (IPv6 /64), kanal ve saat başına yeni anonim ziyaretçi sayısı; fazlası `429` alır. |

## Webhook'lar

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_WEBHOOK_ALLOW_PRIVATE` | `false` | Webhook'ların, OAuth istemci metadata'sının ve tek oturum açma kimlik sağlayıcılarının loopback ve özel ağ adreslerine ulaşmasına izin verir. Yalnızca geliştirme için. |

## Yapay zekâ temsilcisi

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_AI` | `on` | `off` yapay zekâ temsilcisini kaldırır: uç noktaları `404` verir, Claude'a ya da OpenAI'ye hiçbir şey gönderilmez. Açıkken de bir çalışma alanı kendi anahtarını bağlayana kadar bir şey yapmaz. |
| `YUVA_AI_STUB` | `false` | Claude ve OpenAI yerine yerleşik sabit yanıtları koyar; yapay zekâ temsilcisi anahtarsız ve ücretsiz denenebilir. Yalnızca geliştirme ve CI için; `YUVA_SIGNUP=open` ile birlikte açıksa sunucu başlamaz. |
| `YUVA_AI_MAX_DOCUMENTS` | `YUVA_SIGNUP=open` ise `50`, değilse `200` | Bir gelen kutusunun yapay zekâ temsilcisi için yardım merkezi dışında en fazla kaç metin ve dosya eklenebileceği. Aşılırsa eklemek `422 hosted_limit` verir. |

Panelde kurulumu: [Yapay zekâ temsilcisi](ai-agent.md).

## Slack

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_SLACK_CLIENT_ID`, `YUVA_SLACK_CLIENT_SECRET` | atanmamış | Çalışma alanlarının bağlandığı Slack uygulaması ([nasıl oluşturulur](slack.md#slack-uygulamasını-oluşturun)). Üç Slack değişkenini birlikte atayın ya da hiçbirini; atanmamışsa Slack kapalıdır ve `GET /v1/slack` `available: false` döner. |
| `YUVA_SLACK_SIGNING_SECRET` | atanmamış | Uygulamanın imzalama sırrı; imzası ya da zaman damgası (5 dakika) uymayan olayları Yuva reddeder. |

## Web Push

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_VAPID_PUBLIC_KEY` | atanmamış | VAPID genel anahtarı. İki anahtarı birlikte atayın ya da hiçbirini; `yuva vapid-keys` bir çift üretir. |
| `YUVA_VAPID_PRIVATE_KEY` | atanmamış | VAPID özel anahtarı. |
| `YUVA_VAPID_SUBJECT` | `mailto:` + `YUVA_SMTP_FROM` adresi, yoksa `https` ise `YUVA_PUBLIC_URL` | Push servisleri için iletişim adresi: `mailto:…` ya da `https://…`. |

## Push aktarıcısı

Yalnızca `yuva push-relay` okur; yukarıdaki değişkenlerden sadece `YUVA_LISTEN_ADDR`,
`YUVA_CLIENT_IP_HEADER` ve `YUVA_TRUSTED_PROXIES` onun için de geçerlidir. Bkz.
[Aktarıcı çalıştırma](member-apps.md#aktarıcı-çalıştırma).

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `YUVA_RELAY_SECRET` | zorunlu | En az 32 rastgele karakter (`openssl rand -base64 32`). Aktarıcının sunuculara verdiği anahtarları imzalar; değiştirmek onları geçersiz kılar. |
| `YUVA_RELAY_BLOCKED` | atanmamış | Bildirimleri `403 server_blocked` ile reddedilen sunucu kimlikleri, virgülle ayrılır. |
| `YUVA_RELAY_APNS_KEY` | atanmamış | APNs anahtar dosyasının (`.p8`) metni. Dört APNs değişkenini birlikte atayın ya da hiçbirini; aktarıcı APNs, FCM ya da ikisini gerektirir. |
| `YUVA_RELAY_APNS_KEY_ID`, `YUVA_RELAY_APNS_TEAM_ID` | atanmamış | Anahtarın kimliği ve Apple ekip kimliğiniz, her biri 10 karakter. |
| `YUVA_RELAY_APNS_BUNDLE_ID` | atanmamış | iOS uygulamasının paket kimliği. Başka bir iOS uygulamasına bildirim reddedilir. |
| `YUVA_RELAY_FCM_SERVICE_ACCOUNT` | atanmamış | Android uygulamasının Firebase projesindeki bir hizmet hesabının JSON anahtar dosyasının metni. |

## Dağıtık izleme

İzleme, bir uç nokta atanmadıkça kapalıdır. Yuva kendine ait değişken eklemez; standart
[OpenTelemetry](https://opentelemetry.io/docs/specs/otel/configuration/sdk-environment-variables/)
değişkenlerini okur. Sunucunun kullanamayacağı bir değer, sunucuyu başlangıçta `OpenTelemetry:` ile
başlayan bir mesajla durdurur. Bkz. [İşletim](operations.md#dağıtık-izleme).

| Değişken | Varsayılan | Anlamı |
|---|---|---|
| `OTEL_EXPORTER_OTLP_ENDPOINT` | atanmamış | OTLP toplayıcı (collector) adresi, örneğin `http://otel-collector:4318`. Atamak izlemeyi açar. |
| `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` | atanmamış | Yalnızca izler için toplayıcı adresi, verildiği gibi kullanılır. Atamak da izlemeyi açar. |
| `OTEL_EXPORTER_OTLP_PROTOCOL` | `http/protobuf` | `http/protobuf` ya da `grpc` (genelde `4317` portu). `OTEL_EXPORTER_OTLP_TRACES_PROTOCOL` izler için bunu geçersiz kılar. |
| `OTEL_EXPORTER_OTLP_HEADERS` | atanmamış | Toplayıcıya gönderilen başlıklar; virgülle ayrılmış `anahtar=değer` çiftleri, örneğin bir API anahtarı. |
| `OTEL_SERVICE_NAME` | `yuva` | Her span'daki servis adı. |
| `OTEL_RESOURCE_ATTRIBUTES` | atanmamış | Her span'a eklenen öznitelikler, örneğin `deployment.environment=prod`. |
| `OTEL_TRACES_SAMPLER` | her istek izlenir | Örnekleyici, örneğin `parentbased_traceidratio`. Atanmazsa sunucu gelen `traceparent` başlığındaki sampled bayrağını yok sayar. |
| `OTEL_TRACES_SAMPLER_ARG` | atanmamış | Örnekleyicinin argümanı, örneğin `0.1`. |
| `OTEL_SDK_DISABLED` | `false` | `true`, uç nokta atanmış olsa bile izlemeyi kapalı tutar. `OTEL_TRACES_EXPORTER=none` da aynısını yapar. |

Diğer `OTEL_EXPORTER_OTLP_*` değişkenleri (zaman aşımı, sıkıştırma, sertifikalar) ve `OTEL_BSP_*`, OpenTelemetry
kütüphaneleri tarafından belirtimde tanımlandığı gibi okunur.

## Derleme

Sunucunun bildirdiği sürüm (`GET /v1/version`), derleme sırasında Docker build argümanı `VERSION`
ile belirlenir. Ortam değişkeni değildir.

`GET /v1/version` oturum gerektirmez. Yalnızca sunucu sürümünü ve kaydın açık olup olmadığını (`signup`) gösterir.
