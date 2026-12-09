package api

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"fmt"
	"log/slog"
	"math/big"
	"net/http"
	"net/mail"
	"strings"
	"time"
	"uuid"

	yuvamail "github.com/productdevbook/yuva/api/internal/mail"
	"github.com/productdevbook/yuva/api/internal/oas"
	"github.com/productdevbook/yuva/api/internal/signupguard"
	"github.com/productdevbook/yuva/api/internal/store"
)

const (
	codeTTL           = 10 * time.Minute
	codeAttempts      = 5
	codeRateWindow    = 15 * time.Minute
	codesPerEmail     = 5
	codesPerIP        = 30
	failuresPerDay    = 20
	failureWindow     = 24 * time.Hour
	codeReplyDelay    = 800 * time.Millisecond
	webauthnHandleLen = 32
)

var (
	errRateLimited     = problem(http.StatusTooManyRequests, "rate_limited", "too many sign-in codes requested; try again later")
	errInvalidCode     = problem(http.StatusBadRequest, "invalid_code", "the code is not valid")
	errCodeExpired     = problem(http.StatusBadRequest, "code_expired", "the code has expired; request a new one")
	errTooManyAttempts = problem(http.StatusBadRequest, "code_attempts_exceeded", "too many wrong attempts; request a new code")
	errSignInPaused    = problem(http.StatusTooManyRequests, "sign_in_paused", "too many wrong codes for this address today; try again later or use a passkey")
)

func normalizeEmail(e oas.Email) (string, error) {
	a, err := mail.ParseAddress(string(e))
	if err != nil || len(a.Address) > 320 {
		return "", errValidation("email is not a valid address")
	}
	return strings.ToLower(a.Address), nil
}

func hashCode(id uuid.UUID, code string) []byte {
	h := sha256.New()
	h.Write(id[:])
	h.Write([]byte(code))
	return h.Sum(nil)
}

func newCode() string {
	n, err := rand.Int(rand.Reader, big.NewInt(1_000_000))
	if err != nil {
		panic(err)
	}
	return fmt.Sprintf("%06d", n.Int64())
}

// padReply holds the answer until the same time has passed for every address, so the response
// time does not tell whether an address belongs to a member.
func (s *Server) padReply(ctx context.Context, start time.Time) {
	d := s.auth.CodeReplyDelay
	if d == 0 {
		d = codeReplyDelay
	}
	t := time.NewTimer(time.Until(start.Add(d)))
	defer t.Stop()
	select {
	case <-t.C:
	case <-ctx.Done():
	}
}

func (s *Server) RequestSignInCode(ctx context.Context, req oas.RequestSignInCodeRequestObject) (oas.RequestSignInCodeResponseObject, error) {
	defer s.padReply(ctx, time.Now())
	email, err := normalizeEmail(req.Body.Email)
	if err != nil {
		return nil, err
	}
	now := s.now()
	ip := s.clientIP(requestFrom(ctx))
	since := now.Add(-codeRateWindow)
	byEmail, err := s.st.CountLoginCodesByEmail(ctx, store.CountLoginCodesByEmailParams{Email: email, CreatedAt: since})
	if err != nil {
		return nil, err
	}
	byIP, err := s.st.CountLoginCodesByIP(ctx, store.CountLoginCodesByIPParams{Ip: ip, CreatedAt: since})
	if err != nil {
		return nil, err
	}
	if byEmail >= codesPerEmail || byIP >= codesPerIP {
		return nil, errRateLimited
	}
	known, err := s.st.SignInTarget(ctx, store.SignInTargetParams{Email: email, Now: now})
	if err != nil {
		return nil, err
	}
	if s.auth.Signup.Open && s.auth.Signup.Guard != nil && (known == nil || !*known) {
		if s.auth.Signup.Guard.Refuses(ctx, email) {
			s.log.InfoContext(ctx, "sign-up refused", slog.String("domain", signupguard.Domain(email)))
			return oas.RequestSignInCode202Response{}, nil
		}
	}
	var pageLocale *string
	if l := req.Body.Locale; l != nil {
		if !validLocale(*l) {
			return nil, errValidation("locale must be a supported language code")
		}
		v := string(*l)
		pageLocale = &v
	}
	code := newCode()
	id := newID()
	reader := req.Body.Reader != nil && *req.Body.Reader
	if err := s.st.CreateLoginCode(ctx, store.CreateLoginCodeParams{
		ID: id, Email: email, CodeHash: hashCode(id, code), Ip: ip, CreatedAt: now, ExpiresAt: now.Add(codeTTL), Reader: reader, Locale: pageLocale,
	}); err != nil {
		return nil, err
	}
	if !reader && !s.auth.Signup.Open && (known == nil || !*known) {
		return oas.RequestSignInCode202Response{}, nil
	}
	fallback := string(oas.En)
	if pageLocale != nil {
		fallback = *pageLocale
	}
	locale, err := s.localeFor(ctx, email, now, fallback)
	if err != nil {
		return nil, err
	}
	msg, err := yuvamail.Render("sign_in_code", locale, map[string]any{"Code": code, "Minutes": int(codeTTL / time.Minute)})
	if err != nil {
		return nil, err
	}
	msg.To, msg.SignInCode = email, code
	s.sendMail(ctx, msg)
	return oas.RequestSignInCode202Response{}, nil
}

func (s *Server) noticeSignInPaused(ctx context.Context, email string, now time.Time) error {
	if _, err := s.st.GetPersonByEmail(ctx, email); store.IsNotFound(err) {
		return nil
	} else if err != nil {
		return err
	}
	locale, err := s.localeFor(ctx, email, now, string(oas.En))
	if err != nil {
		return err
	}
	msg, err := yuvamail.Render("sign_in_locked", locale, map[string]any{"Failures": failuresPerDay, "Hours": int(failureWindow / time.Hour)})
	if err != nil {
		return err
	}
	msg.To = email
	s.sendMail(ctx, msg)
	return nil
}

func (s *Server) localeFor(ctx context.Context, email string, now time.Time, fallback string) (string, error) {
	p, err := s.st.GetPersonByEmail(ctx, email)
	if err == nil {
		return p.Locale, nil
	}
	if !store.IsNotFound(err) {
		return "", err
	}
	inv, err := s.st.LatestPendingInvite(ctx, store.LatestPendingInviteParams{Email: email, Now: now})
	if store.IsNotFound(err) {
		return fallback, nil
	}
	if err != nil {
		return "", err
	}
	return inv.Locale, nil
}

func (s *Server) VerifySignInCode(ctx context.Context, req oas.VerifySignInCodeRequestObject) (oas.VerifySignInCodeResponseObject, error) {
	email, err := normalizeEmail(req.Body.Email)
	if err != nil {
		return nil, err
	}
	now := s.now()
	var (
		fail   *apiError
		cookie string
		me     oas.Me
		paused bool
	)
	err = s.st.InTx(ctx, func(q *store.Queries) error {
		lc, err := q.LatestLoginCode(ctx, email)
		if store.IsNotFound(err) {
			fail = errInvalidCode
			return nil
		}
		if err != nil {
			return err
		}
		failed, err := q.CountFailedLoginAttempts(ctx, store.CountFailedLoginAttemptsParams{Email: email, CreatedAt: now.Add(-failureWindow)})
		if err != nil {
			return err
		}
		if failed >= failuresPerDay {
			fail = errSignInPaused
			return nil
		}
		if !lc.ExpiresAt.After(now) {
			fail = errCodeExpired
			return nil
		}
		if lc.Attempts >= codeAttempts {
			fail = errTooManyAttempts
			return nil
		}
		attempts, err := q.AddLoginCodeAttempt(ctx, lc.ID)
		if err != nil {
			return err
		}
		if subtle.ConstantTimeCompare(hashCode(lc.ID, req.Body.Code), lc.CodeHash) != 1 {
			fail = errInvalidCode
			if attempts >= codeAttempts {
				fail = errTooManyAttempts
			}
			paused = failed+1 >= failuresPerDay
			return nil
		}
		if err := q.ConsumeLoginCode(ctx, store.ConsumeLoginCodeParams{ID: lc.ID, ConsumedAt: &now}); err != nil {
			return err
		}
		personID, ok, err := acceptInvites(ctx, q, email, nil, now)
		if err != nil {
			return err
		}
		locale := string(oas.En)
		if lc.Locale != nil {
			locale = *lc.Locale
		}
		if !lc.Reader {
			joined, created, err := joinByDomain(ctx, q, email, personID, ok, locale, now)
			if err != nil {
				return err
			}
			if created {
				if err := s.noteOperator(ctx, q, noticeSignup, email, false, nil); err != nil {
					return err
				}
			}
			if joined != uuid.Nil() {
				personID, ok = joined, true
			}
		}
		if !ok && (lc.Reader || s.auth.Signup.Open) {
			p, err := createPerson(ctx, q, email, "", locale)
			if err != nil {
				return err
			}
			if err := s.noteOperator(ctx, q, noticeSignup, email, lc.Reader, nil); err != nil {
				return err
			}
			personID, ok = p.ID, true
		}
		if !ok {
			fail = errInvalidCode
			return nil
		}
		if me, err = s.buildMe(ctx, q, personID); err != nil {
			return err
		}
		cookie, err = s.startSession(ctx, q, personID, methodCode, nil)
		return err
	})
	if err != nil {
		return nil, err
	}
	if paused {
		if err := s.noticeSignInPaused(ctx, email, now); err != nil {
			return nil, err
		}
	}
	if fail != nil {
		return nil, fail
	}
	return oas.VerifySignInCode200JSONResponse{SignedInJSONResponse: oas.SignedInJSONResponse{
		Body: me, Headers: oas.SignedInResponseHeaders{SetCookie: &cookie},
	}}, nil
}

// acceptInvites takes the address's pending invites, of workspace ws only when it is set.
func acceptInvites(ctx context.Context, q *store.Queries, email string, ws *uuid.UUID, now time.Time) (uuid.UUID, bool, error) {
	person, err := q.GetPersonByEmail(ctx, email)
	found := err == nil
	if err != nil && !store.IsNotFound(err) {
		return uuid.Nil(), false, err
	}
	var invites []store.Invite
	if ws != nil {
		invites, err = q.TakePendingInvitesIn(ctx, store.TakePendingInvitesInParams{WorkspaceID: *ws, Email: email, Now: now})
	} else {
		invites, err = q.TakePendingInvites(ctx, store.TakePendingInvitesParams{Email: email, Now: now})
	}
	if err != nil {
		return uuid.Nil(), false, err
	}
	if !found {
		if len(invites) == 0 {
			return uuid.Nil(), false, nil
		}
		if person, err = createPerson(ctx, q, email, "", invites[0].Locale); err != nil {
			return uuid.Nil(), false, err
		}
	}
	for _, inv := range invites {
		m, err := q.CreateMember(ctx, store.CreateMemberParams{
			ID: newID(), WorkspaceID: inv.WorkspaceID, PersonID: person.ID, Role: inv.Role,
		})
		if store.IsNotFound(err) {
			continue
		}
		if err != nil {
			return uuid.Nil(), false, err
		}
		if err := q.ClearMemberRemoval(ctx, store.ClearMemberRemovalParams{WorkspaceID: m.WorkspaceID, PersonID: person.ID}); err != nil {
			return uuid.Nil(), false, err
		}
		joined := principal{workspaceID: m.WorkspaceID, memberID: m.ID}
		if err := writeAudit(ctx, q, joined, now, oas.AuditMemberJoined, oas.AuditTargetMember, m.ID, auditDetails{"role": m.Role}); err != nil {
			return uuid.Nil(), false, err
		}
	}
	return person.ID, true, nil
}

// joinByDomain makes the address a member of the workspace that verified its domain with join on,
// as the workspace's join_role, unless that workspace requires single sign-on or removed the person.
// It returns the person, and whether it was created, or uuid.Nil() when no workspace lets the
// address join.
func joinByDomain(ctx context.Context, q *store.Queries, email string, personID uuid.UUID, found bool, locale string, now time.Time) (uuid.UUID, bool, error) {
	at := strings.LastIndexByte(email, '@')
	if at < 0 {
		return uuid.Nil(), false, nil
	}
	arg := store.FindJoinDomainParams{Domain: email[at+1:]}
	if found {
		arg.PersonID = &personID
	}
	d, err := q.FindJoinDomain(ctx, arg)
	if store.IsNotFound(err) {
		return uuid.Nil(), false, nil
	}
	if err != nil {
		return uuid.Nil(), false, err
	}
	created := false
	if !found {
		person, err := createPerson(ctx, q, email, "", locale)
		if err != nil {
			return uuid.Nil(), false, err
		}
		personID, created = person.ID, true
	}
	m, err := q.CreateMember(ctx, store.CreateMemberParams{ID: newID(), WorkspaceID: d.WorkspaceID, PersonID: personID, Role: d.JoinRole})
	if store.IsNotFound(err) {
		return personID, created, nil
	}
	if err != nil {
		return uuid.Nil(), false, err
	}
	joined := principal{workspaceID: m.WorkspaceID, memberID: m.ID}
	err = writeAudit(ctx, q, joined, now, oas.AuditMemberJoined, oas.AuditTargetMember, m.ID, auditDetails{"role": m.Role, "via": "domain", "domain": d.Domain})
	return personID, created, err
}

func createPerson(ctx context.Context, q *store.Queries, email, name, locale string) (store.Person, error) {
	handle := make([]byte, webauthnHandleLen)
	_, _ = rand.Read(handle)
	return q.CreatePerson(ctx, store.CreatePersonParams{
		ID: newID(), Email: email, Name: name, Locale: locale, WebauthnHandle: handle,
	})
}

func (s *Server) SignOut(ctx context.Context, _ oas.SignOutRequestObject) (oas.SignOutResponseObject, error) {
	if err := s.st.DeleteSession(ctx, principalFrom(ctx).sessionID); err != nil {
		return nil, err
	}
	cookie := s.sessionCookie("", -1)
	return oas.SignOut204Response{Headers: oas.SignOut204ResponseHeaders{SetCookie: &cookie}}, nil
}
