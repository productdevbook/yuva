package api

import (
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"strings"
	"time"
	"uuid"

	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/appstore"
	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/realtime"
	"github.com/productdevbook/yuva/api/internal/store"
)

// Apple answers about 20 lookups a minute per address. The sweep makes at most 10 in any minute, and
// saves at most 5 per window, so 10 around a window's end.
const (
	appStoreCheckEvery    = 6 * time.Hour
	appStoreSweepBatch    = 8
	appStoreSweepSpacing  = 6 * time.Second
	appStoreSweepTimeout  = 3 * time.Minute
	appStoreLookupWaiting = "the App Store was not asked yet; the version is looked up in a few minutes"
	maxUpdateLanguages    = 40
)

var (
	limitAppStoreSaves             = limit{5, time.Minute}
	limitAppStoreSavesPerWorkspace = limit{3, time.Minute}
)

// AppStoreSettings points the App Store lookup elsewhere, for tests; empty asks Apple.
type AppStoreSettings struct {
	LookupURL  string
	HTTPClient *http.Client
}

func newAppStoreClient(d AppStoreSettings) *appstore.Client {
	return &appstore.Client{HTTP: d.HTTPClient, URL: d.LookupURL}
}

func appUpdatesFor(ctx context.Context, q *store.Queries, workspaceID, channelID uuid.UUID) (*store.AppUpdateSetting, error) {
	r, err := q.GetAppUpdateSettings(ctx, store.GetAppUpdateSettingsParams{WorkspaceID: workspaceID, ChannelID: channelID})
	if store.IsNotFound(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &r, nil
}

func appUpdatesByID(ctx context.Context, q *store.Queries, workspaceID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]*store.AppUpdateSetting, error) {
	rows, err := q.ListAppUpdateSettings(ctx, store.ListAppUpdateSettingsParams{WorkspaceID: workspaceID, ChannelIds: ids})
	if err != nil {
		return nil, err
	}
	out := make(map[uuid.UUID]*store.AppUpdateSetting, len(rows))
	for i := range rows {
		out[rows[i].ChannelID] = &rows[i]
	}
	return out, nil
}

func appUpdateMessage(raw []byte) map[string]string {
	out := map[string]string{}
	_ = json.Unmarshal(raw, &out)
	return out
}

func appUpdatesBody(r *store.AppUpdateSetting) oas.AppUpdates {
	if r == nil {
		return oas.AppUpdates{Prompt: true, Message: map[string]string{}}
	}
	return oas.AppUpdates{
		Prompt: r.Prompt, Message: appUpdateMessage(r.Message),
		Ios: oas.AppUpdatesIos{
			AppStoreUrl: r.IosAppStoreUrl, MinimumVersion: r.IosMinimumVersion, LatestVersion: r.IosLatestVersion,
			MinimumOsVersion: r.IosMinimumOsVersion, StoreUrl: r.IosStoreUrl, CheckedAt: r.IosCheckedAt, LastError: r.IosLastError,
		},
		Android: oas.AppUpdatesAndroid{LatestVersion: r.AndroidLatestVersion, MinimumVersion: r.AndroidMinimumVersion},
	}
}

// clientAppUpdate is nil for chat channels. A minimum above the store's version, which a release
// pulled from the store leaves behind, is not sent: it would lock users out with nothing to update to.
func clientAppUpdate(ctx context.Context, q *store.Queries, chat store.ChatChannel, accept, defaultLocale string) (*oas.ClientAppUpdate, error) {
	if app, err := q.IsAppChannel(ctx, store.IsAppChannelParams{WorkspaceID: chat.WorkspaceID, ID: chat.ChannelID}); err != nil || !app {
		return nil, err
	}
	r, err := appUpdatesFor(ctx, q, chat.WorkspaceID, chat.ChannelID)
	if err != nil {
		return nil, err
	}
	if r == nil {
		return &oas.ClientAppUpdate{Prompt: true}, nil
	}
	out := &oas.ClientAppUpdate{Prompt: r.Prompt}
	if text, ok := inLanguage(appUpdateMessage(r.Message), accept, strings.ToLower(defaultLocale)); ok {
		out.Message = &text
	}
	if r.IosLatestVersion != nil {
		out.Ios = &oas.ClientAppUpdateIos{LatestVersion: *r.IosLatestVersion, MinimumOsVersion: r.IosMinimumOsVersion, StoreUrl: deref(r.IosStoreUrl)}
		if r.IosMinimumVersion != nil && appstore.CompareVersions(*r.IosMinimumVersion, *r.IosLatestVersion) <= 0 {
			out.Ios.MinimumVersion = r.IosMinimumVersion
		}
	}
	if r.AndroidLatestVersion != nil {
		out.Android = &oas.ClientAppUpdateAndroid{LatestVersion: *r.AndroidLatestVersion, MinimumVersion: r.AndroidMinimumVersion}
	}
	return out, nil
}

// iosApp is the app to look up: the one the link names, else the one pushes go to.
func iosApp(link, bundleID *string) appstore.App {
	if link != nil {
		_, app, _ := appstore.ParseLink(*link)
		return app
	}
	if bundleID != nil {
		return appstore.ByBundleID(*bundleID)
	}
	return appstore.App{}
}

func pushBundle(r *store.AppPushSetting) *string {
	if r == nil {
		return nil
	}
	return r.ApnsBundleID
}

func versionInput(in, cur *string, field string) (*string, error) {
	if in == nil {
		return cur, nil
	}
	v := strings.TrimSpace(*in)
	if v == "" {
		return nil, nil
	}
	if !appstore.ValidVersion(v) {
		return nil, errValidation(field + " must be 1 to 4 numbers separated by dots, such as 2.4.0, at most 50 characters")
	}
	return &v, nil
}

func appUpdatesParams(workspaceID, channelID uuid.UUID, cur *store.AppUpdateSetting, in *oas.AppUpdatesInput) (store.AppUpdateSetting, error) {
	out := store.AppUpdateSetting{WorkspaceID: workspaceID, ChannelID: channelID, Prompt: true, Message: []byte("{}")}
	if cur != nil {
		out = *cur
	}
	if in == nil {
		return out, nil
	}
	if in.Prompt != nil {
		out.Prompt = *in.Prompt
	}
	var err error
	if in.Message != nil {
		if len(*in.Message) > maxUpdateLanguages {
			return out, errValidation("app.updates.message must have at most 40 languages")
		}
		texts := make(map[string]string, len(*in.Message))
		for tag, text := range *in.Message {
			if len(tag) > 35 || !languagePattern.MatchString(tag) {
				return out, errValidation("app.updates.message is keyed by language tags such as en or tr")
			}
			if strings.ContainsRune(text, 0) {
				return out, errValidation("app.updates.message must be plain text")
			}
			if texts[strings.ToLower(tag)], err = trimmed(text, 1, 300, "app.updates.message "+tag); err != nil {
				return out, err
			}
		}
		out.Message = mustJSON(texts)
	}
	if ios := in.Ios; ios != nil {
		if ios.AppStoreUrl != nil {
			out.IosAppStoreUrl = nil
			if strings.TrimSpace(*ios.AppStoreUrl) != "" {
				link, _, ok := appstore.ParseLink(*ios.AppStoreUrl)
				if !ok {
					return out, errValidation("app.updates.ios.app_store_url must be the app's App Store link, https://apps.apple.com/.../id<digits>")
				}
				out.IosAppStoreUrl = &link
			}
		}
		if out.IosMinimumVersion, err = versionInput(ios.MinimumVersion, out.IosMinimumVersion, "app.updates.ios.minimum_version"); err != nil {
			return out, err
		}
	}
	if android := in.Android; android != nil {
		if out.AndroidLatestVersion, err = versionInput(android.LatestVersion, out.AndroidLatestVersion, "app.updates.android.latest_version"); err != nil {
			return out, err
		}
		if out.AndroidMinimumVersion, err = versionInput(android.MinimumVersion, out.AndroidMinimumVersion, "app.updates.android.minimum_version"); err != nil {
			return out, err
		}
	}
	return out, nil
}

// minimumReachable refuses a minimum version that no version in the store meets.
func minimumReachable(platform string, minimum, latest, lastError *string) error {
	if minimum == nil {
		return nil
	}
	if latest == nil {
		detail := "app.updates." + platform + ".minimum_version needs a known latest version"
		if lastError != nil {
			detail += ": " + *lastError
		}
		return problem(http.StatusBadRequest, "latest_version_unknown", detail)
	}
	if appstore.CompareVersions(*minimum, *latest) > 0 {
		return problem(http.StatusBadRequest, "minimum_above_latest",
			"app.updates."+platform+".minimum_version "+*minimum+" is above the latest version "+*latest+", so no user could update to it")
	}
	return nil
}

// appStoreLookup is what the App Store answered about the app named by key; refused is the
// rate limit that kept it from being asked.
type appStoreLookup struct {
	key     string
	release appstore.Release
	err     error
	refused error
}

func (l *appStoreLookup) apply(r *store.AppUpdateSetting, now time.Time) {
	switch {
	case l.refused != nil:
		r.IosCheckedAt, r.IosLastError = nil, new(appStoreLookupWaiting)
	case l.err != nil:
		r.IosCheckedAt, r.IosLastError = &now, new(truncateRunes(l.err.Error(), 1000))
	default:
		r.IosCheckedAt, r.IosLastError = &now, nil
		r.IosLatestVersion, r.IosStoreUrl, r.IosMinimumOsVersion = &l.release.Version, &l.release.StoreURL, nil
		if l.release.MinimumOSVersion != "" {
			r.IosMinimumOsVersion = &l.release.MinimumOSVersion
		}
	}
}

// nameIOSApp forgets what was read about another app.
func nameIOSApp(r *store.AppUpdateSetting, key string) {
	if r.IosLookup == key {
		return
	}
	r.IosLookup = key
	r.IosLatestVersion, r.IosMinimumOsVersion, r.IosStoreUrl, r.IosCheckedAt, r.IosLastError = nil, nil, nil, nil, nil
}

// appStoreLookupForSave asks the App Store, before the save's transaction, about the app the save
// names when it is another one, has no known version yet, or the save wants a minimum above the known
// version. Over the rate limit it does not ask and the sweep does so within minutes.
func (s *Server) appStoreLookupForSave(ctx context.Context, p principal, channelID uuid.UUID, in *oas.AppChannelInput) (*appStoreLookup, error) {
	if in == nil {
		return nil, nil
	}
	namesIOS := in.Updates != nil && in.Updates.Ios != nil
	namesBundle := in.Push != nil && in.Push.Apns != nil
	if !namesIOS && !namesBundle {
		return nil, nil
	}
	cur, err := appUpdatesFor(ctx, s.st.Queries, p.workspaceID, channelID)
	if err != nil {
		return nil, err
	}
	next, err := appUpdatesParams(p.workspaceID, channelID, cur, in.Updates)
	if err != nil {
		return nil, err
	}
	push, err := appPushFor(ctx, s.st.Queries, p.workspaceID, channelID)
	if err != nil {
		return nil, err
	}
	bundle := pushBundle(push)
	if namesBundle {
		bundle = nil
		if b := strings.TrimSpace(deref(in.Push.Apns.BundleId)); b != "" && (in.Push.Apns.PrivateKey == nil || strings.TrimSpace(*in.Push.Apns.PrivateKey) != "") {
			bundle = &b
		}
	}
	app := iosApp(next.IosAppStoreUrl, bundle)
	key := app.Key()
	if key == "" {
		return nil, nil
	}
	if next.IosLookup == key {
		known := next.IosLatestVersion
		if !namesIOS || (known != nil && (next.IosMinimumVersion == nil || appstore.CompareVersions(*next.IosMinimumVersion, *known) <= 0)) {
			return nil, nil
		}
	}
	out := &appStoreLookup{key: key}
	if err := s.rateLimit(ctx, rateCheck{"app-store:workspace:" + p.workspaceID.String(), limitAppStoreSavesPerWorkspace}, rateCheck{"app-store", limitAppStoreSaves}); err != nil {
		out.refused = err
		return out, nil
	}
	out.release, out.err = s.appStore.Lookup(ctx, app)
	return out, ctx.Err()
}

// saveAppUpdates runs after saveAppPush, whose bundle id names the app when there is no link.
func (s *Server) saveAppUpdates(ctx context.Context, q *store.Queries, p principal, channelID uuid.UUID, in *oas.AppChannelInput, lookup *appStoreLookup) error {
	if in.Updates == nil && (in.Push == nil || in.Push.Apns == nil) {
		return nil
	}
	cur, err := appUpdatesFor(ctx, q, p.workspaceID, channelID)
	if err != nil {
		return err
	}
	var before store.AppUpdateSetting
	if cur != nil {
		before = *cur
	}
	next, err := appUpdatesParams(p.workspaceID, channelID, cur, in.Updates)
	if err != nil {
		return err
	}
	push, err := appPushFor(ctx, q, p.workspaceID, channelID)
	if err != nil {
		return err
	}
	nameIOSApp(&next, iosApp(next.IosAppStoreUrl, pushBundle(push)).Key())
	if lookup != nil && lookup.key == next.IosLookup {
		lookup.apply(&next, s.now())
	}
	if next.IosLookup != before.IosLookup || !equalPtr(next.IosMinimumVersion, before.IosMinimumVersion) {
		if err := minimumReachable("ios", next.IosMinimumVersion, next.IosLatestVersion, next.IosLastError); err != nil {
			if lookup != nil && lookup.refused != nil {
				return lookup.refused
			}
			return err
		}
	}
	if !equalPtr(next.AndroidLatestVersion, before.AndroidLatestVersion) || !equalPtr(next.AndroidMinimumVersion, before.AndroidMinimumVersion) {
		if err := minimumReachable("android", next.AndroidMinimumVersion, next.AndroidLatestVersion, nil); err != nil {
			return err
		}
	}
	next.UpdatedAt = s.now()
	if err := q.SaveAppUpdateSettings(ctx, store.SaveAppUpdateSettingsParams(next)); err != nil {
		return err
	}
	for _, m := range []struct {
		platform oas.AppPlatform
		from, to *string
	}{{oas.Ios, before.IosMinimumVersion, next.IosMinimumVersion}, {oas.Android, before.AndroidMinimumVersion, next.AndroidMinimumVersion}} {
		if equalPtr(m.from, m.to) {
			continue
		}
		details := auditDetails{"platform": string(m.platform)}
		if m.from != nil {
			details["from"] = *m.from
		}
		if m.to != nil {
			details["to"] = *m.to
		}
		if err := s.audit(ctx, q, p, oas.AuditChannelMinimumVersionChanged, oas.AuditTargetChannel, channelID, details); err != nil {
			return err
		}
	}
	return nil
}

type appStoreSweepWorker struct {
	river.WorkerDefaults[jobs.AppStoreSweepArgs]
	s *Server
}

func (w *appStoreSweepWorker) Work(ctx context.Context, _ *river.Job[jobs.AppStoreSweepArgs]) error {
	_, err := w.s.SweepAppStore(ctx)
	return err
}

func (w *appStoreSweepWorker) Timeout(*river.Job[jobs.AppStoreSweepArgs]) time.Duration {
	return appStoreSweepTimeout
}

// SweepAppStore looks up the iOS apps, in every workspace, that were not checked for
// appStoreCheckEvery, the ones never checked first, and says how many it took. A failure stays with its app.
func (s *Server) SweepAppStore(ctx context.Context) (int, error) {
	due, err := s.st.DueAppStoreChecks(ctx, store.DueAppStoreChecksParams{CheckedBefore: s.now().Add(-appStoreCheckEvery), Lim: appStoreSweepBatch})
	if err != nil {
		return 0, err
	}
	for i, d := range due {
		if i > 0 {
			if err := s.sleep(ctx, appStoreSweepSpacing); err != nil {
				return i, err
			}
		}
		if err := s.refreshAppStore(ctx, d); err != nil {
			if ctx.Err() != nil {
				return i, ctx.Err()
			}
			s.log.WarnContext(ctx, "app store lookup", slog.String("channel_id", d.ChannelID.String()), slog.Any("error", err))
		}
	}
	return len(due), nil
}

func (s *Server) refreshAppStore(ctx context.Context, d store.DueAppStoreChecksRow) error {
	app := iosApp(d.IosAppStoreUrl, d.ApnsBundleID)
	lookup := appStoreLookup{key: app.Key()}
	lookup.release, lookup.err = s.appStore.Lookup(ctx, app)
	if ctx.Err() != nil {
		return ctx.Err()
	}
	var inbox *uuid.UUID
	err := s.st.InTx(ctx, func(q *store.Queries) error {
		inboxID, err := q.LockAppStoreChannel(ctx, store.LockAppStoreChannelParams{WorkspaceID: d.WorkspaceID, ChannelID: d.ChannelID})
		if store.IsNotFound(err) {
			return nil
		}
		if err != nil {
			return err
		}
		cur, err := appUpdatesFor(ctx, q, d.WorkspaceID, d.ChannelID)
		if err != nil {
			return err
		}
		push, err := appPushFor(ctx, q, d.WorkspaceID, d.ChannelID)
		if err != nil {
			return err
		}
		next, err := appUpdatesParams(d.WorkspaceID, d.ChannelID, cur, nil)
		if err != nil {
			return err
		}
		if iosApp(next.IosAppStoreUrl, pushBundle(push)).Key() != lookup.key {
			return nil
		}
		before, now := next, s.now()
		nameIOSApp(&next, lookup.key)
		lookup.apply(&next, now)
		released := !equalPtr(before.IosLatestVersion, next.IosLatestVersion) || !equalPtr(before.IosMinimumOsVersion, next.IosMinimumOsVersion) ||
			!equalPtr(before.IosStoreUrl, next.IosStoreUrl)
		if !released && before.IosLookup == next.IosLookup && equalPtr(before.IosLastError, next.IosLastError) {
			return q.TouchAppStoreCheck(ctx, store.TouchAppStoreCheckParams{WorkspaceID: d.WorkspaceID, ChannelID: d.ChannelID, Now: now})
		}
		next.UpdatedAt = now
		if err := q.SaveAppUpdateSettings(ctx, store.SaveAppUpdateSettingsParams(next)); err != nil {
			return err
		}
		if released {
			inbox = &inboxID
		}
		return nil
	})
	if err != nil || inbox == nil {
		return err
	}
	s.signal(ctx, realtime.Event{Type: realtime.ChannelUpdated, WorkspaceID: d.WorkspaceID, InboxID: inbox, Data: mustJSON(channelRef{ID: d.ChannelID})})
	return nil
}
