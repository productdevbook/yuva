package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	netmail "net/mail"
	"os"
	"os/signal"
	"runtime/debug"
	"strings"
	"syscall"
	"time"
	_ "time/tzdata"

	"github.com/go-webauthn/webauthn/webauthn"

	"github.com/productdevbook/yuva/api/internal/ai"
	"github.com/productdevbook/yuva/api/internal/api"
	"github.com/productdevbook/yuva/api/internal/awsses"
	"github.com/productdevbook/yuva/api/internal/cfsaas"
	"github.com/productdevbook/yuva/api/internal/config"
	"github.com/productdevbook/yuva/api/internal/email"
	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/mail"
	"github.com/productdevbook/yuva/api/internal/metrics"
	"github.com/productdevbook/yuva/api/internal/push"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/secret"
	"github.com/productdevbook/yuva/api/internal/signupguard"
	"github.com/productdevbook/yuva/api/internal/storage"
	"github.com/productdevbook/yuva/api/internal/store"
	"github.com/productdevbook/yuva/api/internal/telemetry"
)

var version = ""

const usageText = `usage:
  yuva serve [--migrate=false]   (applies database migrations first unless disabled)
  yuva migrate up|down|status
  yuva bootstrap --email <address> --workspace <name> [--name <name>] [--locale <code>] [--allow-existing]
  yuva ingest-email --to <address> [--from <address>] < message.eml
  yuva api-key create --workspace <id|name> --name <name> [--scope <scope>]... [--inbox <id>]...   (prints only the secret, once)
  yuva api-key list --workspace <id|name>
  yuva api-key revoke <id>
  yuva inbox create --workspace <id|name> --name <name> [--slug <slug>] [--locale <tag>] [--timezone <zone>] [--mode live|async] [--expected-reply-minutes <n>] [--purpose support|mail]
  yuva inbox list --workspace <id|name>
  yuva inbox ses-tenant show --workspace <id|name> [--inbox <id|slug>]
  yuva inbox ses-tenant sync (--workspace <id|name> [--inbox <id|slug>] | --all) [--dry-run]
  yuva inbox ses-tenant reinstate --workspace <id|name> --inbox <id|slug>
  yuva channel create-email --workspace <id|name> --inbox <id|slug> --name <name> --address <address> [--display-name <name>] [--from-address <address>]
      [--smtp-host <host> [--smtp-port <n>] [--tls starttls|tls|none] [--smtp-username <name>] [--smtp-password-file <path|->]]
  yuva channel create-chat --workspace <id|name> --inbox <id|slug> --name <name> --origin <origin>... [--allow-anonymous] [--ask-email-offline=false] [--greeting <text>]
      (prints the channel id and its public key, tab-separated)
  yuva channel list --workspace <id|name> --inbox <id|slug>
  yuva workspace delete --workspace <id|name> --yes
  yuva workspace broadcasts approve|deny|suspend --workspace <id|name> [--reason <text>]
  yuva workspace broadcasts limit --workspace <id|name> --daily <n>   (0 removes the limit)
  yuva workspace broadcasts show --workspace <id|name>
  yuva workspace analytics-limit --workspace <id|name> <events|0>   (0 removes the limit)
  yuva analytics property create --workspace <id|name> --name <name> --domain <host>... [--inbox <id|slug>] [--platform web|ios|android]... [--timezone <zone>]
      (prints the property id and its public key, tab-separated)
  yuva analytics property list --workspace <id|name>
  yuva analytics geoip-update   (downloads this month's DB-IP Lite database into YUVA_GEOIP_DIR)
  yuva person delete --email <address> --yes
  yuva master-key rotate [--batch <n>]   (re-seals what YUVA_MASTER_KEY_PREVIOUS sealed under YUVA_MASTER_KEY)
  yuva master-key check [--batch <n>]    (exits non-zero while anything is not under YUVA_MASTER_KEY alone)
  yuva vapid-keys                (prints a new Web Push key pair)
  yuva push-relay                (sends other servers' encrypted notifications to the member apps; needs no database)
  yuva templates render [--dir templates/email]   (writes each gallery template's preview.<locale>.html)
  yuva mcp stdio --url <server> --key <key>   (bridges stdio to the server's /mcp; or YUVA_URL, YUVA_API_KEY)`

func main() {
	log := slog.New(telemetry.Handler{Handler: slog.NewJSONHandler(os.Stderr, nil)})
	slog.SetDefault(log)
	if len(os.Args) < 2 {
		fmt.Fprintln(os.Stderr, usageText)
		os.Exit(2)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if os.Args[1] == "vapid-keys" {
		if err := vapidKeys(); err != nil {
			log.Error("fatal", slog.Any("error", err))
			os.Exit(1)
		}
		return
	}
	if os.Args[1] == "push-relay" {
		if err := pushRelay(ctx, log, os.Args[2:]); err != nil {
			log.Error("fatal", slog.Any("error", err))
			os.Exit(1)
		}
		return
	}
	if os.Args[1] == "templates" {
		if err := templatesCLI(os.Args[2:], os.Stdout); err != nil {
			log.Error("fatal", slog.Any("error", err))
			os.Exit(1)
		}
		return
	}
	if os.Args[1] == "mcp" {
		if err := mcpCLI(ctx, os.Args[2:], os.Stdin, os.Stdout, os.Stderr, log); err != nil {
			log.Error("fatal", slog.Any("error", err))
			os.Exit(1)
		}
		return
	}
	cfg, err := config.Load(buildVersion())
	if err == nil {
		switch os.Args[1] {
		case "serve":
			err = serve(ctx, cfg, log, os.Args[2:])
		case "migrate":
			err = migrate(ctx, cfg, log, os.Args[2:])
		case "bootstrap":
			err = bootstrap(ctx, cfg, log, os.Args[2:])
		case "api-key":
			err = apiKeyCLI(ctx, cfg, os.Args[2:])
		case "analytics":
			if len(os.Args) > 2 && os.Args[2] == "geoip-update" {
				err = geoipUpdate(ctx, cfg, os.Args[3:], os.Stdout)
				break
			}
			err = operatorCLI(ctx, cfg, os.Args[1], os.Args[2:])
		case "inbox", "channel", "workspace", "person", "master-key":
			err = operatorCLI(ctx, cfg, os.Args[1], os.Args[2:])
		case "ingest-email":
			os.Exit(ingestEmail(ctx, cfg, log, os.Args[2:]))
		default:
			fmt.Fprintln(os.Stderr, usageText)
			os.Exit(2)
		}
	}
	if err != nil {
		log.Error("fatal", slog.Any("error", err))
		os.Exit(1)
	}
}

func buildVersion() string {
	if version != "" {
		return version
	}
	if info, ok := debug.ReadBuildInfo(); ok {
		for _, s := range info.Settings {
			if s.Key == "vcs.revision" && len(s.Value) >= 12 {
				return s.Value[:12]
			}
		}
	}
	return "dev"
}

func masterKeys(cfg config.Config) (*secret.Key, error) {
	if _, err := secret.ParseKey(cfg.MasterKey); err != nil {
		return nil, fmt.Errorf("YUVA_MASTER_KEY: %w", err)
	}
	k, err := secret.ParseKeys(cfg.MasterKey, cfg.MasterKeyPrevious)
	if err != nil {
		return nil, fmt.Errorf("YUVA_MASTER_KEY_PREVIOUS: %w", err)
	}
	return k, nil
}

func openStore(ctx context.Context, cfg config.Config) (*store.Store, error) {
	if err := cfg.RequireDatabase(); err != nil {
		return nil, err
	}
	st, err := store.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		return nil, err
	}
	waitCtx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	if err := st.WaitReady(waitCtx); err != nil {
		st.Close()
		return nil, err
	}
	return st, nil
}

func migrateUp(ctx context.Context, st *store.Store, log *slog.Logger) error {
	if err := st.MigrateUp(ctx, log); err != nil {
		return err
	}
	return jobs.Migrate(ctx, st.Pool, log)
}

func serve(ctx context.Context, cfg config.Config, log *slog.Logger, args []string) error {
	fs := flag.NewFlagSet("serve", flag.ContinueOnError)
	runMigrations := fs.Bool("migrate", true, "apply database migrations before serving")
	if err := fs.Parse(args); err != nil {
		return err
	}
	if err := cfg.RequireMasterKey(); err != nil {
		return err
	}
	masterKey, err := masterKeys(cfg)
	if err != nil {
		return err
	}
	if masterKey.HasPrevious() {
		log.Warn("YUVA_MASTER_KEY_PREVIOUS is set: values sealed under it still open; run yuva master-key rotate and yuva master-key check, then remove it")
	}
	objects, err := openStorage(cfg.Storage)
	if err != nil {
		return err
	}
	pushKeys := push.Keys{PublicKey: cfg.VAPID.PublicKey, PrivateKey: cfg.VAPID.PrivateKey, Subject: cfg.VAPID.Subject}
	if cfg.VAPID.Enabled() {
		if err := pushKeys.Check(); err != nil {
			return fmt.Errorf("YUVA_VAPID_PRIVATE_KEY, YUVA_VAPID_PUBLIC_KEY: %w", err)
		}
	} else {
		log.Warn("YUVA_VAPID_PUBLIC_KEY is not set; Web Push notifications are off (yuva vapid-keys makes a pair)")
	}
	stopTelemetry, err := telemetry.Setup(ctx, cfg.Version)
	if err != nil {
		return fmt.Errorf("OpenTelemetry: %w", err)
	}
	defer func() {
		flushCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := stopTelemetry(flushCtx); err != nil {
			log.Warn("traces not flushed", slog.Any("error", err))
		}
	}()
	if telemetry.Enabled() {
		log.Info("OpenTelemetry traces are on")
	}
	st, err := openStore(ctx, cfg)
	if err != nil {
		return err
	}
	defer st.Close()
	if *runMigrations {
		if err := migrateUp(ctx, st, log); err != nil {
			return err
		}
	}
	hub := realtime.NewHub(256)
	go realtime.Listen(ctx, cfg.DatabaseURL, st.Queries, hub, log)
	if cfg.MetricsAddr != "" {
		go metrics.Serve(ctx, cfg.MetricsAddr, log)
	}
	wa, err := webauthn.New(&webauthn.Config{
		RPID:          cfg.WebAuthnRPID,
		RPDisplayName: cfg.WebAuthnRPName,
		RPOrigins:     cfg.WebAuthnOrigins,
	})
	if err != nil {
		return fmt.Errorf("webauthn: %w", err)
	}
	var mailer mail.Mailer = mail.Log{Log: log, Full: cfg.MailLogFull}
	switch {
	case cfg.SMTP.Enabled():
		mailer = mail.SMTP{Config: cfg.SMTP}
	case cfg.MailLogFull:
		log.Warn("YUVA_SMTP_HOST is not set; e-mails, sign-in codes included, are written to the log instead of being sent")
	default:
		log.Warn("YUVA_SMTP_HOST is not set; e-mails are not sent: the log shows sign-in codes and, for other mail, only the recipient's domain (YUVA_MAIL_LOG=full on a localhost instance writes whole mails)")
	}
	srv := api.New(api.Deps{
		Log:      log,
		Store:    st,
		Version:  cfg.Version,
		Mailer:   mail.Async{Mailer: mailer, Log: log, Timeout: 30 * time.Second},
		WebAuthn: wa,
		Auth: api.AuthSettings{
			PublicURL:          cfg.PublicURL,
			CookieSecure:       cfg.CookieSecure,
			LocaleCookieDomain: cfg.LocaleCookieDomain,
			ClientIPHeader:     cfg.ClientIPHeader,
			TrustedProxies:     cfg.TrustedProxies,
			FirstPartyClients:  api.ClientList(cfg.OAuthFirstPartyClients),
			MemberAppsOff:      !cfg.MemberApps,
			Signup: api.SignupSettings{
				Open:                cfg.SignupOpen,
				WorkspacesPerPerson: cfg.SignupWorkspacesPerPerson,
				WorkspacesPerIP:     cfg.SignupWorkspacesPerIP,
				Guard:               signupguard.New(cfg.SignupBlockedDomains, net.DefaultResolver),
			},
		},
		Secrets: masterKey,
		Storage: objects,
		Attachments: api.AttachmentSettings{
			MaxBytes: cfg.Attachments.MaxBytes,
			Types:    cfg.Attachments.Types,
		},
		Hub:              hub,
		Ingress:          ingressSettings(cfg),
		Chat:             api.ChatSettings{EmailDelay: cfg.ChatEmailDelay, AnonymousContactsPerHour: cfg.AnonymousContactsPerHour, DiscussionEmailDelay: cfg.DiscussionEmailDelay},
		Webhooks:         api.WebhookSettings{AllowPrivate: cfg.WebhookAllowPrivate},
		SMTPAllowPrivate: cfg.SMTPAllowPrivate,
		Push:             api.PushSettings{Keys: pushKeys, Relay: cfg.PushRelay},
		Slack:            api.SlackSettings{ClientID: cfg.SlackClientID, ClientSecret: cfg.SlackClientSecret, SigningSecret: cfg.SlackSigningSecret},
		AI:               api.AISettings{Off: !cfg.AI, Provider: ai.New(cfg.AIStub), MaxDocuments: cfg.AIMaxDocuments},
		DisableMCP:       !cfg.MCP,
		DisablePanel:     !cfg.Panel,
		DisableWidget:    !cfg.Widget,
		OperatorEmails:   cfg.OperatorEmails,

		EmailImagesMaxBytes: cfg.EmailImagesMaxBytes,
		PanelAnalyticsKey:   cfg.PanelAnalyticsKey,
		Imports:             api.ImportSettings{MaxRows: cfg.ImportMaxRows},
		Migrations:          migrationSettings(cfg),
		AuditDays:           cfg.AuditDays,
		Broadcasts: api.BroadcastSettings{
			Mode: cfg.Broadcasts, DailyRecipients: cfg.BroadcastDailyRecipients, LinkURL: cfg.MailLinkURL,
		},
		Analytics: analyticsSettings(cfg),
		SES:       sesSettings(cfg),
		Status: api.StatusSettings{URL: cfg.StatusURL, HomeOff: !cfg.StatusHome, HomePage: cfg.StatusHomePage, Monitors: cfg.StatusMonitors, NoticesOff: !cfg.StatusNotices, NoticesDaily: cfg.StatusNoticesDaily, MaxSubscribers: cfg.StatusMaxSubscribers,
			MinInterval: cfg.StatusMinInterval, CanaryURLs: cfg.StatusCanaryURLs, CanariesOff: cfg.StatusCanariesOff, AllowPrivate: cfg.WebhookAllowPrivate && !cfg.SignupOpen,
			Domains: cfg.StatusDomains, CNAME: cfg.StatusCNAME, DomainLimit: cfg.StatusDomainLimit, Cloudflare: cloudflareClient(cfg)},
		Help:      api.HelpSettings{URL: cfg.HelpURL, Off: !cfg.Help, MaxArticles: cfg.HelpMaxArticles},
		Roadmap:   api.RoadmapSettings{Off: !cfg.Roadmap, MaxIdeas: cfg.RoadmapMaxIdeas},
		Changelog: api.ChangelogSettings{Off: !cfg.WhatsNew, MaxEntries: cfg.ChangelogMaxEntries},
	})
	if cfg.SMTPAllowPrivate {
		log.Warn("YUVA_SMTP_ALLOW_PRIVATE is set; e-mail channels may send through SMTP servers on private and loopback addresses")
	}
	if cfg.WebhookAllowPrivate {
		log.Warn("YUVA_WEBHOOK_ALLOW_PRIVATE is set; webhooks may reach private and loopback addresses")
	}
	if cfg.MigrationAllowPrivate {
		log.Warn("YUVA_MIGRATION_ALLOW_PRIVATE is set; migrations may connect to mail servers on private and loopback addresses")
	}
	if cfg.IngressSecret == "" {
		log.Warn("YUVA_INGRESS_SECRET is not set; /ingress/email refuses all mail")
	}
	if !cfg.Analytics.On {
		log.Info("YUVA_ANALYTICS is off; analytics endpoints, the script and collection are not served")
	}
	if cfg.Analytics.On && cfg.Analytics.MonthlyEvents == 0 {
		log.Warn("YUVA_ANALYTICS_MONTHLY_EVENTS is 0; a workspace without its own limit has no cap on analytics events")
	}
	if cfg.IngressAcceptV1 {
		log.Warn("YUVA_INGRESS_ACCEPT_V1 is set; /ingress/email accepts v1 signatures, which do not cover the envelope sender")
	}
	if cfg.IngressSecret != "" && cfg.IngressAcceptV2 {
		log.Warn("YUVA_INGRESS_ACCEPT_V2 is on; /ingress/email accepts v2 signatures, whose body is read before it is authenticated. Set it to false once every Email Worker signs v3")
	}
	if cfg.IngressSecret != "" && cfg.IngressAuthservID == "" {
		log.Warn("YUVA_INGRESS_AUTHSERV_ID is not set; DMARC is treated as unknown for all inbound mail: none is marked spam for failing it, no greeting, rule reply or rating request is e-mailed to a sender, and abuse reports and mailbox cutover are not accepted")
	}
	if err := srv.KeepOptOutKeys(ctx); err != nil {
		return err
	}
	analyticsWorkers := 0
	if cfg.Analytics.On {
		analyticsWorkers = cfg.Analytics.Workers
	}
	queue, err := jobs.New(st.Pool, st.Queries, log, cfg.BroadcastWorkers, cfg.MigrationWorkers, analyticsWorkers, cfg.SES.Enabled(), srv.AddWorkers)
	if err != nil {
		return fmt.Errorf("job queue: %w", err)
	}
	if err := queue.Start(ctx); err != nil {
		return fmt.Errorf("job queue: %w", err)
	}
	defer func() {
		stopCtx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		_ = queue.Stop(stopCtx)
	}()
	httpSrv := &http.Server{
		Addr:              cfg.ListenAddr,
		Handler:           srv.Handler(),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       2 * time.Minute,
	}
	flushCtx, stopFlush := context.WithCancel(context.WithoutCancel(ctx))
	defer stopFlush()
	flushed := make(chan struct{})
	go func() {
		srv.RunAnalytics(flushCtx)
		close(flushed)
	}()
	helpFlushed := make(chan struct{})
	go func() {
		srv.RunHelpCounters(flushCtx)
		close(helpFlushed)
	}()
	go func() {
		<-ctx.Done()
		hub.StopAll(realtime.ReasonRestart)
		shutdown, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		_ = httpSrv.Shutdown(shutdown)
		stopFlush()
	}()
	log.Info("listening", slog.String("addr", cfg.ListenAddr), slog.String("version", cfg.Version))
	if err := httpSrv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	<-flushed
	<-helpFlushed
	return nil
}

func analyticsSettings(cfg config.Config) api.AnalyticsSettings {
	a := cfg.Analytics
	return api.AnalyticsSettings{
		Off: !a.On, Buffer: a.Buffer, VisitCache: a.VisitCache, SaltGrace: a.SaltGrace, MonthlyEvents: a.MonthlyEvents,
		PropertyEventsPerMinute: a.PropertyEventsPerMinute, PropertiesPerWorkspace: a.PropertiesPerWorkspace,
		RawDays: a.RawDays, RollupTop: a.RollupTop, GeoIP: a.GeoIP, GeoIPDir: a.GeoIPDir, GeoIPFile: a.GeoIPFile,
	}
}

func sesSettings(cfg config.Config) api.SESSettings {
	if !cfg.SES.Enabled() {
		return api.SESSettings{}
	}
	return api.SESSettings{
		Client: awsses.New(awsses.Config{Region: cfg.SES.Region, AccessKeyID: cfg.SES.AccessKeyID, SecretAccessKey: cfg.SES.SecretAccessKey}),
		Region: cfg.SES.Region, ConfigurationSet: cfg.SES.ConfigurationSet, TenantPrefix: cfg.SES.TenantPrefix,
	}
}

func vapidKeys() error {
	public, private, err := push.GenerateKeys()
	if err != nil {
		return err
	}
	fmt.Printf("YUVA_VAPID_PUBLIC_KEY=%s\nYUVA_VAPID_PRIVATE_KEY=%s\n", public, private)
	return nil
}

func openStorage(c config.Storage) (storage.Storage, error) {
	if c.Driver == "s3" {
		return storage.NewS3(storage.S3Config{
			Endpoint: c.S3Endpoint, Region: c.S3Region, Bucket: c.S3Bucket,
			AccessKeyID: c.S3AccessKeyID, SecretAccessKey: c.S3SecretAccessKey, PathStyle: c.S3PathStyle,
		})
	}
	return storage.NewLocal(c.Dir)
}

func migrate(ctx context.Context, cfg config.Config, log *slog.Logger, args []string) error {
	if len(args) != 1 {
		return errors.New("usage: yuva migrate up|down|status")
	}
	st, err := openStore(ctx, cfg)
	if err != nil {
		return err
	}
	defer st.Close()
	switch args[0] {
	case "up":
		return migrateUp(ctx, st, log)
	case "down":
		return st.MigrateDown(ctx, log)
	case "status":
		statuses, err := st.MigrationStatus(ctx, log)
		if err != nil {
			return err
		}
		for _, s := range statuses {
			applied := "pending"
			if !s.AppliedAt.IsZero() {
				applied = s.AppliedAt.Format(time.RFC3339)
			}
			fmt.Printf("%05d  %-40s  %s\n", s.Source.Version, s.Source.Path, applied)
		}
		return nil
	default:
		return fmt.Errorf("unknown migrate command %q", args[0])
	}
}

func bootstrap(ctx context.Context, cfg config.Config, log *slog.Logger, args []string) error {
	fs := flag.NewFlagSet("bootstrap", flag.ContinueOnError)
	var in api.BootstrapInput
	fs.StringVar(&in.Email, "email", "", "e-mail address of the first owner")
	fs.StringVar(&in.Workspace, "workspace", "", "name of the workspace")
	fs.StringVar(&in.Name, "name", "", "display name of the owner")
	fs.StringVar(&in.Locale, "locale", "en", "panel and e-mail language of the owner, such as en, tr or pt-BR")
	fs.BoolVar(&in.AllowExisting, "allow-existing", false, "create a workspace even if one exists")
	if err := fs.Parse(args); err != nil {
		return err
	}
	st, err := openStore(ctx, cfg)
	if err != nil {
		return err
	}
	defer st.Close()
	if err := migrateUp(ctx, st, log); err != nil {
		return err
	}
	res, err := api.Bootstrap(ctx, st, in)
	if err != nil {
		return err
	}
	fmt.Printf("workspace %s\nmember    %s\nowner     %s\n", res.WorkspaceID, res.MemberID, in.Email)
	return nil
}

func apiKeyCLI(ctx context.Context, cfg config.Config, args []string) error {
	st, err := openStore(ctx, cfg)
	if err != nil {
		return err
	}
	defer st.Close()
	return apiKey(ctx, st, args, os.Stdout, os.Stderr)
}

const (
	exitDataErr  = 65
	exitNoUser   = 67
	exitTempFail = 75
	exitNoPerm   = 77
)

// ingestEmail is for MTAs that pipe a message into a command; the exit codes follow sysexits.h,
// which MTAs map to permanent or temporary failures.
func ingressSettings(cfg config.Config) api.IngressSettings {
	out := api.IngressSettings{
		Secret: cfg.IngressSecret, SESTopicARNs: cfg.SESTopicARNs, SenderHourlyCap: cfg.EmailSenderHourlyCap,
		AcceptV1: cfg.IngressAcceptV1, AcceptV2: cfg.IngressAcceptV2, AuthservID: cfg.IngressAuthservID, MaxConcurrent: cfg.IngressMaxConcurrent,
		SpamHeader: cfg.IngressSpamHeader.Name, SpamValue: cfg.IngressSpamHeader.Value,
		ForwardingDomain: cfg.ForwardingDomain,
	}
	if a, err := netmail.ParseAddress(cfg.SMTP.From); err == nil {
		out.OwnAddresses = []string{strings.ToLower(a.Address)}
	}
	return out
}

func migrationSettings(cfg config.Config) api.MigrationSettings {
	out := api.MigrationSettings{
		Sources: cfg.MigrationSources, AllowPrivate: cfg.MigrationAllowPrivate, MaxActive: cfg.MigrationMaxActive,
		MaxBytes: cfg.MigrationMaxBytes, MaxMessageBytes: cfg.MigrationMaxMessageBytes, UploadMaxBytes: cfg.MigrationUploadMaxBytes,
		SyncMaxDays: cfg.MigrationSyncMaxDays, AuditDays: cfg.MigrationAuditDays,
		MicrosoftClientID: cfg.MicrosoftClientID, MicrosoftClientSecret: cfg.MicrosoftClientSecret, MicrosoftTenant: cfg.MicrosoftTenant,
	}
	if a, err := netmail.ParseAddress(cfg.SMTP.From); err == nil && cfg.SMTP.Enabled() {
		out.ProbeSMTP = &email.SMTPConfig{Host: cfg.SMTP.Host, Port: cfg.SMTP.Port, Username: cfg.SMTP.Username, Password: cfg.SMTP.Password, TLS: cfg.SMTP.TLS}
		out.ProbeFrom = strings.ToLower(a.Address)
	}
	return out
}

func ingestEmail(ctx context.Context, cfg config.Config, log *slog.Logger, args []string) int {
	fs := flag.NewFlagSet("ingest-email", flag.ContinueOnError)
	to := fs.String("to", "", "envelope recipient")
	from := fs.String("from", "", "envelope sender")
	if err := fs.Parse(args); err != nil || *to == "" {
		fmt.Fprintln(os.Stderr, "usage: yuva ingest-email --to <address> [--from <address>] < message.eml")
		return 64
	}
	raw, err := io.ReadAll(io.LimitReader(os.Stdin, api.MaxIngressBytes+1))
	if err != nil {
		fmt.Fprintln(os.Stderr, "read message:", err)
		return exitTempFail
	}
	if err := cfg.RequireMasterKey(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		return exitTempFail
	}
	masterKey, err := masterKeys(cfg)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return exitTempFail
	}
	objects, err := openStorage(cfg.Storage)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return exitTempFail
	}
	st, err := openStore(ctx, cfg)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return exitTempFail
	}
	defer st.Close()
	srv := api.New(api.Deps{
		Log: log, Store: st, Version: cfg.Version, Mailer: mail.Log{Log: log, Full: cfg.MailLogFull}, Secrets: masterKey, Storage: objects,
		Attachments: api.AttachmentSettings{MaxBytes: cfg.Attachments.MaxBytes, Types: cfg.Attachments.Types},
		Ingress:     ingressSettings(cfg),
	})
	res, err := srv.IngestEmail(ctx, *to, *from, true, raw)
	var ie *api.IngestError
	if errors.As(err, &ie) {
		fmt.Fprintln(os.Stderr, ie.Reason)
		switch {
		case ie.Status >= 500:
			return exitTempFail
		case ie.Status == http.StatusNotFound:
			return exitNoUser
		case ie.Status == http.StatusBadRequest || ie.Status == http.StatusRequestEntityTooLarge:
			return exitDataErr
		default:
			return exitNoPerm
		}
	}
	if err != nil {
		log.Error("ingest email", slog.Any("error", err))
		fmt.Fprintln(os.Stderr, "Temporary failure, try again later")
		return exitTempFail
	}
	fmt.Println(res.Status)
	return 0
}

func cloudflareClient(cfg config.Config) *cfsaas.Client {
	if cfg.CloudflareZoneID == "" || cfg.CloudflareAPIToken == "" {
		return nil
	}
	return &cfsaas.Client{ZoneID: cfg.CloudflareZoneID, Token: cfg.CloudflareAPIToken, HTTP: &http.Client{Timeout: 30 * time.Second}}
}
