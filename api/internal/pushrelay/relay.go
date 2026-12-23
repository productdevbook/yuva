// Package pushrelay delivers the encrypted notifications of any Yuva server to the member apps
// through APNs and FCM. It keeps no database: a server's key is its id signed with the relay's
// secret, and the limits are counted in this process.
package pushrelay

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
	"uuid"

	"github.com/productdevbook/yuva/api/internal/apppush"
	"github.com/productdevbook/yuva/api/internal/clientip"
	"github.com/productdevbook/yuva/api/internal/config"
	"github.com/productdevbook/yuva/api/internal/oas"
)

const (
	keyPrefix       = "yuva_rk_"
	maxBody         = 16 << 10
	maxPayload      = 3500
	maxToken        = 1024
	maxAppID        = 155
	maxCollapseID   = 64
	maxTTL          = 28 * 24 * 60 * 60
	upstreamTimeout = 20 * time.Second
)

type Deps struct {
	Config config.Relay
	Log    *slog.Logger
	Push   *apppush.Client
	Now    func() time.Time
}

type Relay struct {
	cfg     config.Relay
	log     *slog.Logger
	push    *apppush.Client
	now     func() time.Time
	blocked map[uuid.UUID]bool

	limits        limiter
	addresses     windows
	serverMinute  windows
	serverDay     windows
	serverDevices windows
	devices       windows
	limitLog      windows

	production atomic.Bool
	sandbox    atomic.Bool
}

func New(d Deps) *Relay {
	r := &Relay{
		cfg: d.Config, log: d.Log, push: d.Push, now: d.Now, blocked: map[uuid.UUID]bool{},
		addresses:     windows{lim: limitServersPerAddress},
		serverMinute:  windows{name: "server per minute", lim: limitServerMinute},
		serverDay:     windows{name: "server per day", lim: limitServerDay},
		serverDevices: windows{name: "device per server", lim: limitDevicePerServer},
		devices:       windows{name: "device from all servers", lim: limitDevice},
		limitLog:      windows{lim: limitLimitLog},
	}
	if r.now == nil {
		r.now = time.Now
	}
	for _, id := range d.Config.Blocked {
		r.blocked[id] = true
	}
	return r
}

func (r *Relay) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	mux.HandleFunc("POST /v1/servers", r.createServer)
	mux.HandleFunc("POST /v1/push", r.send)
	mux.HandleFunc("/", func(w http.ResponseWriter, _ *http.Request) {
		writeProblem(w, http.StatusNotFound, "not_found", "no such resource")
	})
	return mux
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeProblem(w http.ResponseWriter, status int, code, detail string) {
	w.Header().Set("Content-Type", "application/problem+json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(oas.Problem{
		Type: "about:blank", Title: http.StatusText(status), Status: int32(status), Code: code, Detail: &detail,
	})
}

func rateLimited(w http.ResponseWriter, wait time.Duration) {
	secs := max(int(math.Ceil(wait.Seconds())), 1)
	w.Header().Set("Retry-After", strconv.Itoa(secs))
	writeProblem(w, http.StatusTooManyRequests, "rate_limited", fmt.Sprintf("too many requests; try again in %d seconds", secs))
}

func (r *Relay) sign(serverID string) string {
	m := hmac.New(sha256.New, r.cfg.Secret)
	m.Write([]byte("yuva push relay server key\x00" + serverID))
	return base64.RawURLEncoding.EncodeToString(m.Sum(nil))
}

func (r *Relay) server(req *http.Request) (uuid.UUID, bool) {
	scheme, key, _ := strings.Cut(req.Header.Get("Authorization"), " ")
	rest, ok := strings.CutPrefix(strings.TrimSpace(key), keyPrefix)
	if !ok || !strings.EqualFold(scheme, "Bearer") {
		return uuid.UUID{}, false
	}
	id, sig, _ := strings.Cut(rest, ".")
	if !hmac.Equal([]byte(sig), []byte(r.sign(id))) {
		return uuid.UUID{}, false
	}
	server, err := uuid.Parse(id)
	return server, err == nil
}

// addressKey is the caller's address as a rate limit key. Some proxies forward the address with its
// port, which changes with every connection; everything that is no address shares one key.
func (r *Relay) addressKey(req *http.Request) string {
	from := &http.Request{RemoteAddr: req.RemoteAddr, Header: http.Header{}}
	for _, v := range req.Header.Values(r.cfg.ClientIPHeader) {
		for hop := range strings.SplitSeq(v, ",") {
			from.Header.Add(r.cfg.ClientIPHeader, withoutPort(strings.TrimSpace(hop)))
		}
	}
	ip := clientip.Of(from, r.cfg.ClientIPHeader, r.cfg.TrustedProxies)
	if _, err := netip.ParseAddr(ip); err != nil {
		return "unreadable"
	}
	return clientip.RateKey(ip)
}

func withoutPort(v string) string {
	if a, err := netip.ParseAddrPort(v); err == nil {
		return a.Addr().String()
	}
	if inner, ok := strings.CutPrefix(v, "["); ok {
		return strings.TrimSuffix(inner, "]")
	}
	return v
}

func (r *Relay) createServer(w http.ResponseWriter, req *http.Request) {
	if wait, _ := r.limits.take(r.now(), check{r.addressKey(req), &r.addresses}); wait > 0 {
		rateLimited(w, wait)
		return
	}
	id := uuid.NewV4().String()
	r.log.InfoContext(req.Context(), "relay key given out", slog.String("server_id", id))
	writeJSON(w, http.StatusCreated, map[string]string{"server_id": id, "key": keyPrefix + id + "." + r.sign(id)})
}

type pushRequest struct {
	Platform    string `json:"platform"`
	Environment string `json:"environment"`
	AppID       string `json:"app_id"`
	Token       string `json:"token"`
	DeviceID    string `json:"device_id"`
	Payload     string `json:"payload"`
	CollapseID  string `json:"collapse_id"`
	Urgency     string `json:"urgency"`
	TTL         *int64 `json:"ttl"`
}

func (p pushRequest) invalid() string {
	switch {
	case p.Platform != "ios" && p.Platform != "android":
		return "platform must be ios or android"
	case p.Environment != "production" && p.Environment != "sandbox":
		return "environment must be production or sandbox"
	case p.Token == "" || len(p.Token) > maxToken:
		return "token must be 1 to 1024 characters"
	case p.AppID == "" || len(p.AppID) > maxAppID:
		return "app_id must be 1 to 155 characters"
	case p.Urgency != "normal" && p.Urgency != "high":
		return "urgency must be normal or high"
	case p.TTL == nil || *p.TTL < 0 || *p.TTL > maxTTL:
		return "ttl must be 0 to 2419200 seconds"
	case len(p.CollapseID) > maxCollapseID || strings.ContainsFunc(p.CollapseID, func(c rune) bool { return c < '!' || c > '~' }):
		return "collapse_id must be at most 64 printable ASCII characters without spaces"
	}
	if _, err := uuid.Parse(p.DeviceID); err != nil {
		return "device_id must be a UUID"
	}
	if _, err := base64.StdEncoding.Strict().DecodeString(p.Payload); err != nil || p.Payload == "" || strings.ContainsAny(p.Payload, "\r\n") {
		return "payload must be base64"
	}
	return ""
}

func (r *Relay) send(w http.ResponseWriter, req *http.Request) {
	server, ok := r.server(req)
	if !ok {
		writeProblem(w, http.StatusUnauthorized, "invalid_key", "unknown relay key")
		return
	}
	if r.blocked[server] {
		writeProblem(w, http.StatusForbidden, "server_blocked", "this server is blocked")
		return
	}
	if r.limited(w, req, server, check{string(server[:]), &r.serverMinute}, check{string(server[:]), &r.serverDay}) {
		return
	}
	var p pushRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, req.Body, maxBody)).Decode(&p); err != nil {
		if _, tooLarge := errors.AsType[*http.MaxBytesError](err); tooLarge {
			payloadTooLarge(w)
			return
		}
		writeProblem(w, http.StatusBadRequest, "validation_failed", "the body must be a JSON object with the fields of a push")
		return
	}
	if len(p.Payload) > maxPayload {
		payloadTooLarge(w)
		return
	}
	if detail := p.invalid(); detail != "" {
		writeProblem(w, http.StatusBadRequest, "validation_failed", detail)
		return
	}
	if (p.Platform == "ios" && (r.cfg.APNs == nil || r.cfg.APNs.BundleID != p.AppID)) || (p.Platform == "android" && r.cfg.FCM == nil) {
		appNotServed(w)
		return
	}
	device := sha256.Sum256([]byte(p.Token))
	if r.limited(w, req, server, check{string(server[:]) + string(device[:]), &r.serverDevices}, check{string(device[:]), &r.devices}) {
		return
	}
	r.answer(w, req, server, p, r.deliver(req.Context(), server, p))
}

// limited counts the push, or refuses it and logs the server at most once a minute.
func (r *Relay) limited(w http.ResponseWriter, req *http.Request, server uuid.UUID, checks ...check) bool {
	now := r.now()
	wait, full := r.limits.take(now, checks...)
	if full == nil {
		return false
	}
	if logged, _ := r.limits.take(now, check{string(server[:]), &r.limitLog}); logged == 0 {
		r.log.WarnContext(req.Context(), "push limit reached", slog.String("server_id", server.String()), slog.String("limit", full.name))
	}
	rateLimited(w, wait)
	return true
}

func payloadTooLarge(w http.ResponseWriter) {
	writeProblem(w, http.StatusRequestEntityTooLarge, "payload_too_large", "payload is larger than 3500 characters")
}

func appNotServed(w http.ResponseWriter) {
	writeProblem(w, http.StatusUnprocessableEntity, "app_not_served", "this relay does not send to this app")
}

// collapseID keeps one server's notifications from replacing another's on the same device.
func collapseID(server uuid.UUID, id string) string {
	if id == "" {
		return ""
	}
	sum := sha256.Sum256([]byte(string(server[:]) + id))
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

func (r *Relay) deliver(ctx context.Context, server uuid.UUID, p pushRequest) apppush.Result {
	ctx, cancel := context.WithTimeout(ctx, upstreamTimeout)
	defer cancel()
	n := apppush.Encrypted{
		Payload: p.Payload, DeviceID: p.DeviceID, CollapseID: collapseID(server, p.CollapseID),
		High: p.Urgency == "high", TTL: time.Duration(*p.TTL) * time.Second,
	}
	if p.Platform == "android" {
		return r.push.SendFCMEncrypted(ctx, r.cfg.FCM, r.cfg.FCM.ProjectID, p.Token, n)
	}
	a, worked := *r.cfg.APNs, &r.sandbox
	if a.Production = p.Environment == "production"; a.Production {
		worked = &r.production
	}
	res := r.push.SendAPNsEncrypted(ctx, a, p.Token, n)
	switch {
	case res.OK():
		worked.Store(true)
	case res.BadToken && worked.Load():
		res.Gone = true
	}
	return res
}

func (r *Relay) answer(w http.ResponseWriter, req *http.Request, server uuid.UUID, p pushRequest, res apppush.Result) {
	switch {
	case res.OK():
		writeJSON(w, http.StatusOK, struct{}{})
	case res.Gone:
		writeProblem(w, http.StatusGone, "token_gone", "the device token is no longer valid")
	case res.WrongSender:
		appNotServed(w)
	default:
		r.log.WarnContext(req.Context(), "push not accepted", slog.String("server_id", server.String()),
			slog.String("platform", p.Platform), slog.String("environment", p.Environment), slog.String("error", withoutURL(res.Err)))
		writeProblem(w, http.StatusBadGateway, "upstream_unavailable", "APNs or FCM did not accept the message; try again")
	}
}

// withoutURL drops the request's URL from err: APNs has the device token in it.
func withoutURL(err error) string {
	if u, ok := errors.AsType[*url.Error](err); ok {
		err = u.Err
	}
	return err.Error()
}
