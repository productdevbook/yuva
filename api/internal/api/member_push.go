package api

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"
	"uuid"

	"github.com/SherClockHolmes/webpush-go"
	"github.com/riverqueue/river"

	"github.com/productdevbook/yuva/api/internal/jobs"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/store"
	"github.com/productdevbook/yuva/api/internal/webhook"
)

const (
	maxPushPlaintext  = 2500
	maxRelayAnswer    = 64 << 10
	maxRelayKeyLength = 1000
	maxRelayWait      = 7 * 24 * 60 * 60

	// The relay gives APNs and FCM 20 seconds; giving up before it answers would send a delivered push again.
	relayTimeout = 30 * time.Second
	// A key and a push, both once more after a 401.
	devicePushTimeout = 4*relayTimeout + 10*time.Second
)

// pushTarget is one browser or one member app device a notification goes to.
type pushTarget struct {
	subscription uuid.UUID
	device       uuid.UUID
}

// pushOn reports whether this server can push to members at all, to browsers or to member apps.
func (s *Server) pushOn() bool { return s.push != nil || s.relay != nil }

// pushesToApp reports whether devices of a grant get pushes: a relay is set, the client is a member app the
// operator has not turned off, and the grant may read conversations, which every push quotes or counts.
func (s *Server) pushesToApp(clientKey string, scopes []string) bool {
	return s.relay != nil && s.firstParty(clientKey) && !s.memberAppRefused(clientKey) && slices.Contains(scopes, string(oas.ConversationsRead))
}

// pushTargetsFor lists where a notification in the workspace goes to now: nowhere while the person
// paused notifications or is inside their quiet hours.
func (s *Server) pushTargetsFor(ctx context.Context, memberID, personID, ws uuid.UUID, now time.Time) ([]pushTarget, error) {
	m, err := s.personMute(ctx, personID, now)
	if err != nil || m.noPush() {
		return nil, err
	}
	var out []pushTarget
	if s.push != nil {
		subs, err := s.st.ListLivePushSubscriptionIDs(ctx, store.ListLivePushSubscriptionIDsParams{PersonID: personID, Now: now, WorkspaceID: &ws})
		if err != nil {
			return nil, err
		}
		for _, id := range subs {
			out = append(out, pushTarget{subscription: id})
		}
	}
	if s.relay != nil {
		devices, err := s.st.ListPushableDevices(ctx, store.ListPushableDevicesParams{WorkspaceID: ws, MemberID: memberID})
		if err != nil {
			return nil, err
		}
		for _, d := range devices {
			if s.pushesToApp(d.ClientKey, d.Scopes) {
				out = append(out, pushTarget{device: d.ID})
			}
		}
	}
	return out, nil
}

// pushJobs is one job for each target; a names the workspace and leaves the subscription open.
func pushJobs(targets []pushTarget, a PushArgs) []river.InsertManyParams {
	out := make([]river.InsertManyParams, len(targets))
	for i, t := range targets {
		var args river.JobArgs
		if t.device != uuid.Nil() {
			args = DevicePushArgs{
				WorkspaceID: *a.WorkspaceID, DeviceID: t.device, Payload: a.Payload, TTL: a.TTL, Urgency: a.Urgency, CollapseID: a.Topic, MessageID: a.MessageID, Scope: a.Scope,
			}
		} else {
			a.SubscriptionID = t.subscription
			args = a
		}
		out[i] = river.InsertManyParams{Args: args, InsertOpts: pushOpts()}
	}
	return out
}

type DevicePushArgs struct {
	WorkspaceID uuid.UUID       `json:"workspace_id"`
	DeviceID    uuid.UUID       `json:"device_id"`
	Payload     json.RawMessage `json:"payload"`
	TTL         int             `json:"ttl"`
	Urgency     string          `json:"urgency"`
	CollapseID  string          `json:"collapse_id,omitempty"`
	MessageID   *uuid.UUID      `json:"message_id,omitempty"`
	Scope       oas.ApiKeyScope `json:"scope,omitempty"`
}

func (DevicePushArgs) Kind() string { return "push_device_send" }

func (DevicePushArgs) InsertOpts() river.InsertOpts {
	return river.InsertOpts{Queue: jobs.OutboundQueue}
}

type devicePushWorker struct {
	river.WorkerDefaults[DevicePushArgs]
	s *Server
}

func (w *devicePushWorker) Work(ctx context.Context, job *river.Job[DevicePushArgs]) error {
	retry, wait, err := w.s.SendDevicePush(ctx, job.Args)
	if err != nil {
		return err
	}
	return devicePushAgain(retry, wait, job.CreatedAt.Add(time.Duration(job.Args.TTL)*time.Second), w.s.now())
}

// devicePushAgain is what a job returns after an attempt: a wait the relay asked for costs no attempt, and a
// push that would be out of date by then is given up.
func devicePushAgain(retry bool, wait time.Duration, expires, now time.Time) error {
	switch {
	case !retry:
		return nil
	case wait <= 0:
		return errPushRetry
	case now.Add(wait).After(expires):
		return nil
	}
	return river.JobSnooze(wait)
}

func (w *devicePushWorker) Timeout(*river.Job[DevicePushArgs]) time.Duration {
	return devicePushTimeout
}

// SendDevicePush makes one attempt to deliver a push to a member app through the relay. It reports whether to
// try again, and how long the relay asked to wait before that.
func (s *Server) SendDevicePush(ctx context.Context, a DevicePushArgs) (bool, time.Duration, error) {
	if s.relay == nil {
		return false, 0, nil
	}
	for renewed := false; ; renewed = true {
		// Asking for the key can take long, so what the app may read is checked after it.
		k, r, err := s.relayKey(ctx)
		if err != nil {
			return false, 0, err
		}
		d, badge, ok, err := s.deviceToPush(ctx, a)
		if err != nil || !ok {
			return false, 0, err
		}
		if r.err == nil {
			key, err := s.secrets.Open(d.Key, deviceKeyContext(a.WorkspaceID, d.ID))
			if err != nil {
				return false, 0, s.devicePushFailed(ctx, a.WorkspaceID, d, "the device's key does not open with the master key; the app must register again")
			}
			var n oas.PushNotification
			if err := json.Unmarshal(a.Payload, &n); err != nil {
				return false, 0, err
			}
			payload, err := sealPush(key, d.ID, pushPlaintext(n, badge))
			if err != nil {
				return false, 0, err
			}
			r = s.relay.post(ctx, "/v1/push", k.Key, s.relayAgent(), relayMessage{
				Platform: d.Platform, Environment: d.Environment, AppID: d.AppID, Token: d.Token, DeviceID: d.ID.String(),
				Payload: payload, CollapseID: a.CollapseID, Urgency: a.Urgency, TTL: a.TTL,
			}, nil)
			if r.status == http.StatusUnauthorized && !renewed {
				if err := s.dropRelayKey(ctx, k.ServerID); err != nil {
					return false, 0, err
				}
				continue
			}
		}
		switch {
		case r.err == nil:
			return false, 0, s.st.DevicePushSucceeded(ctx, store.DevicePushSucceededParams{WorkspaceID: a.WorkspaceID, ID: d.ID, Token: d.Token, Now: s.now()})
		case r.status == http.StatusGone:
			s.log.InfoContext(ctx, "member device removed", slog.String("device_id", d.ID.String()), slog.Any("reason", r.err))
			_, err := s.st.DropMemberDevice(ctx, store.DropMemberDeviceParams{WorkspaceID: a.WorkspaceID, ID: d.ID, Token: d.Token})
			return false, 0, err
		}
		return r.retry, r.wait, s.devicePushFailed(ctx, a.WorkspaceID, d, r.err.Error())
	}
}

func (s *Server) devicePushFailed(ctx context.Context, ws uuid.UUID, d store.GetLiveMemberDeviceRow, reason string) error {
	return s.st.DevicePushFailed(ctx, store.DevicePushFailedParams{WorkspaceID: ws, ID: d.ID, Token: d.Token, Now: s.now(), Error: reason})
}

// deviceToPush is the device a push goes to and its unread count, when its app could still read what the
// push shows.
func (s *Server) deviceToPush(ctx context.Context, a DevicePushArgs) (d store.GetLiveMemberDeviceRow, badge int64, ok bool, err error) {
	if live, err := s.workspaceLive(ctx, a.WorkspaceID); err != nil || !live {
		return d, 0, false, err
	}
	d, err = s.st.GetLiveMemberDevice(ctx, store.GetLiveMemberDeviceParams{WorkspaceID: a.WorkspaceID, ID: a.DeviceID, Now: s.now()})
	if store.IsNotFound(err) {
		return d, 0, false, nil
	}
	if err != nil {
		return d, 0, false, err
	}
	if !s.pushesToApp(d.ClientKey, d.Scopes) || d.Resource != s.apiResource() || d.DraftsOnly || d.InboxLimited {
		return d, 0, false, nil
	}
	// The built-in apps ask for no scope of a manager's page; what the member chose to hear of reaches them.
	if a.Scope != "" && !builtinClient(d.ClientKey) && !slices.Contains(d.Scopes, string(a.Scope)) {
		return d, 0, false, nil
	}
	var refused *apiError
	if err := s.ssoGate(ctx, a.WorkspaceID, d.PersonID, d.Role, d.SsoSettingsID); errors.As(err, &refused) {
		return d, 0, false, nil
	} else if err != nil {
		return d, 0, false, err
	}
	if badge, err = s.unreadFeed(ctx, principal{workspaceID: a.WorkspaceID, memberID: d.MemberID, role: d.Role}); err != nil {
		return d, 0, false, err
	}
	ok, err = s.pushStillShown(ctx, &a.WorkspaceID, a.MessageID, a.Payload, d.PersonID)
	return d, badge, ok, err
}

type devicePush struct {
	oas.PushNotification
	Badge int64 `json:"badge"`
}

// pushPlaintext is what the device decrypts, at most maxPushPlaintext bytes: the body is cut first,
// then the title.
func pushPlaintext(n oas.PushNotification, badge int64) []byte {
	p := devicePush{PushNotification: n, Badge: badge}
	encode := func() []byte {
		var b bytes.Buffer
		e := json.NewEncoder(&b)
		e.SetEscapeHTML(false)
		if err := e.Encode(p); err != nil {
			panic(err)
		}
		return bytes.TrimSuffix(b.Bytes(), []byte("\n"))
	}
	for _, text := range []*string{&p.Body, &p.Title} {
		if len(encode()) <= maxPushPlaintext {
			break
		}
		r := []rune(*text)
		tooLong := sort.Search(len(r), func(i int) bool {
			*text = string(r[:i]) + "…"
			return len(encode()) > maxPushPlaintext
		})
		*text = ""
		if tooLong > 0 {
			*text = string(r[:tooLong-1]) + "…"
		}
	}
	return encode()
}

// sealPush encrypts for one device: base64 of nonce, ciphertext and tag, with the device id's text as
// additional data.
func sealPush(key []byte, device uuid.UUID, plain []byte) (string, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return "", err
	}
	aead, err := cipher.NewGCM(block)
	if err != nil {
		return "", err
	}
	nonce := make([]byte, aead.NonceSize())
	_, _ = rand.Read(nonce)
	return base64.StdEncoding.EncodeToString(aead.Seal(nonce, nonce, plain, []byte(device.String()))), nil
}

// pushRelay is the relay that hands encrypted pushes to APNs and FCM. fetching lets one job at a time
// ask it for this server's key.
type pushRelay struct {
	url      string
	client   webpush.HTTPClient
	fetching chan struct{}
}

type relayMessage struct {
	Platform    string `json:"platform"`
	Environment string `json:"environment"`
	AppID       string `json:"app_id"`
	Token       string `json:"token"`
	DeviceID    string `json:"device_id"`
	Payload     string `json:"payload"`
	CollapseID  string `json:"collapse_id,omitempty"`
	Urgency     string `json:"urgency"`
	TTL         int    `json:"ttl"`
}

type relayServer struct {
	ServerID string `json:"server_id"`
	Key      string `json:"key"`
}

// relayResult is one answer of the relay; status is 0 when none came.
type relayResult struct {
	status int
	retry  bool
	// wait is the Retry-After of an answer worth trying again.
	wait time.Duration
	err  error
}

// relayProblems are the answers this server knows. What a relay writes is never kept or logged: it could
// repeat the device token or the key it was sent.
var relayProblems = map[int]struct{ code, meaning string }{
	http.StatusBadRequest:            {"validation_failed", "it did not accept the message"},
	http.StatusUnauthorized:          {"invalid_key", "it does not know this server's key"},
	http.StatusForbidden:             {"server_blocked", "it blocks this server"},
	http.StatusGone:                  {"token_gone", "the device token is no longer valid"},
	http.StatusRequestEntityTooLarge: {"payload_too_large", "the message is too large"},
	http.StatusUnprocessableEntity:   {"app_not_served", "it does not send to this app"},
	http.StatusTooManyRequests:       {"rate_limited", "too many messages"},
	http.StatusBadGateway:            {"upstream_unavailable", "APNs or FCM did not accept the message"},
}

func relayProblem(status int, body []byte) error {
	var p struct {
		Code string `json:"code"`
	}
	_ = json.Unmarshal(body, &p)
	if known, ok := relayProblems[status]; ok && p.Code == known.code {
		return fmt.Errorf("the push relay answered %d %s: %s", status, known.code, known.meaning)
	}
	return fmt.Errorf("the push relay answered %d", status)
}

func relayUnreachable(err error) relayResult {
	var slow net.Error
	switch {
	case errors.Is(err, webhook.ErrRefusedAddress):
		return relayResult{err: errors.New("the push relay is on an address this server does not connect to")}
	case errors.As(err, &slow) && slow.Timeout():
		return relayResult{retry: true, err: errors.New("the push relay did not answer in time")}
	}
	return relayResult{retry: true, err: errors.New("the push relay could not be reached")}
}

func relayWait(h http.Header) time.Duration {
	secs, err := strconv.Atoi(strings.TrimSpace(h.Get("Retry-After")))
	if err != nil || secs < 1 {
		return 0
	}
	return time.Duration(min(secs, maxRelayWait)) * time.Second
}

func (r *pushRelay) post(ctx context.Context, path, key, agent string, body, into any) relayResult {
	var reader io.Reader
	if body != nil {
		reader = bytes.NewReader(mustJSON(body))
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, r.url+path, reader)
	if err != nil {
		return relayResult{err: err}
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if key != "" {
		req.Header.Set("Authorization", "Bearer "+key)
	}
	req.Header.Set("User-Agent", agent)
	res, err := r.client.Do(req)
	if err != nil {
		return relayUnreachable(err)
	}
	defer res.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(res.Body, maxRelayAnswer))
	out := relayResult{status: res.StatusCode}
	if res.StatusCode/100 != 2 {
		out.err = relayProblem(res.StatusCode, raw)
		if out.retry = res.StatusCode == http.StatusTooManyRequests || res.StatusCode >= 500; out.retry {
			out.wait = relayWait(res.Header)
		}
		return out
	}
	if into == nil {
		return out
	}
	if err == nil {
		err = json.Unmarshal(raw, into)
	}
	if err != nil {
		return relayResult{status: res.StatusCode, retry: true, err: errors.New("the push relay's answer cannot be read")}
	}
	return out
}

func relayKeyContext(url, serverID string) []byte {
	return []byte("push-relay:" + url + ":" + serverID)
}

func (s *Server) relayAgent() string { return "Yuva-Push/" + s.version }

func (s *Server) dropRelayKey(ctx context.Context, serverID string) error {
	return s.st.DropPushRelayKey(ctx, store.DropPushRelayKeyParams{RelayUrl: s.relay.url, ServerID: serverID})
}

// savedRelayKey is the stored key, or none: one the master key can no longer open is dropped.
func (s *Server) savedRelayKey(ctx context.Context) (relayServer, bool, error) {
	row, err := s.st.GetPushRelayKey(ctx, s.relay.url)
	if store.IsNotFound(err) {
		return relayServer{}, false, nil
	}
	if err != nil {
		return relayServer{}, false, err
	}
	key, err := s.secrets.Open(row.Key, relayKeyContext(row.RelayUrl, row.ServerID))
	if err != nil {
		return relayServer{}, false, s.dropRelayKey(ctx, row.ServerID)
	}
	return relayServer{ServerID: row.ServerID, Key: string(key)}, true, nil
}

// relayToken says whether v can be kept and sent in a header.
func relayToken(v string) bool {
	return v != "" && len(v) <= maxRelayKeyLength && !strings.ContainsFunc(v, func(c rune) bool { return c <= ' ' || c > '~' })
}

// relayKey is this server's key at the relay, fetched by the first send that needs it.
func (s *Server) relayKey(ctx context.Context) (relayServer, relayResult, error) {
	k, ok, err := s.savedRelayKey(ctx)
	if err != nil || ok {
		return k, relayResult{}, err
	}
	select {
	case s.relay.fetching <- struct{}{}:
		defer func() { <-s.relay.fetching }()
	case <-ctx.Done():
		return relayServer{}, relayResult{}, ctx.Err()
	}
	if k, ok, err = s.savedRelayKey(ctx); err != nil || ok {
		return k, relayResult{}, err
	}
	var got relayServer
	if r := s.relay.post(ctx, "/v1/servers", "", s.relayAgent(), nil, &got); r.err != nil {
		// 410 is about a device only on /v1/push.
		r.status = 0
		return relayServer{}, r, nil
	}
	if !relayToken(got.ServerID) || !relayToken(got.Key) {
		return relayServer{}, relayResult{err: errors.New("the push relay gave no usable key")}, nil
	}
	row, err := s.st.SavePushRelayKey(ctx, store.SavePushRelayKeyParams{
		RelayUrl: s.relay.url, ServerID: got.ServerID, Key: s.secrets.Seal([]byte(got.Key), relayKeyContext(s.relay.url, got.ServerID)), Now: s.now(),
	})
	if err != nil {
		return relayServer{}, relayResult{}, err
	}
	if row.ServerID != got.ServerID {
		if key, err := s.secrets.Open(row.Key, relayKeyContext(row.RelayUrl, row.ServerID)); err == nil {
			return relayServer{ServerID: row.ServerID, Key: string(key)}, relayResult{}, nil
		}
	}
	return got, relayResult{}, nil
}
