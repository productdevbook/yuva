package email

import (
	"bytes"
	"maps"
	"net/mail"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/inbucket/html2text"
	"github.com/jhillyerd/enmime/v2"
)

type Address struct {
	Name  string
	Email string
}

type Attachment struct {
	Filename    string
	ContentType string
	ContentID   string
	Inline      bool
	Data        []byte
}

type Message struct {
	MessageID   string
	InReplyTo   []string
	References  []string
	From        Address
	To          []Address
	Cc          []Address
	Subject     string
	Date        time.Time
	Text        string
	HTML        string
	Attachments []Attachment
	Auto        bool
	AuthResults string
	Headers     map[string]string
	Bounce      *Bounce
	Feedback    *Feedback

	AllAuthResults []string
	DKIMSignatures []string
	singleFrom     bool
	Probe          string
	MigrationProbe string

	replyTo      []Address
	headerValues func(string) []string
	// listed: some header starts with List-.
	listed bool
}

const (
	DMARCPass    = "pass"
	DMARCFail    = "fail"
	DMARCNone    = "none"
	DMARCUnknown = "unknown"
)

var keptHeaders = []string{
	"Date", "Reply-To", "Return-Path", "Auto-Submitted", "Precedence", "X-Autoreply", "X-Autorespond",
	"X-Auto-Response-Suppress", "List-Id", "List-Post", "List-Unsubscribe", "List-Unsubscribe-Post", "X-Mailer", "User-Agent",
}

var parser = enmime.NewParser(enmime.MaxMIMEParts(1000), enmime.SkipMalformedParts(true), enmime.DisableTextConversion(true))

// maxTextFromHTMLBytes bounds the HTML turned into text for a message without a text part:
// converting costs about a quarter of a second per megabyte.
const maxTextFromHTMLBytes = 1 << 20

func Parse(raw []byte) (*Message, error) {
	env, err := parser.ReadEnvelope(bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	m := &Message{
		MessageID:  NormalizeID(env.GetHeader("Message-ID")),
		InReplyTo:  boundedIDs(env.GetHeader("In-Reply-To"), maxInReplyTo, 0),
		References: boundedIDs(env.GetHeader("References"), 1, maxInboundRefs-1),
		Subject:    strings.TrimSpace(env.GetHeader("Subject")),
		Text:       env.Text,
		HTML:       env.HTML,
		Headers:    map[string]string{},
	}
	if m.Text == "" && m.HTML != "" {
		h := m.HTML
		if len(h) > maxTextFromHTMLBytes {
			h = h[:maxTextFromHTMLBytes]
		}
		m.Text, _ = html2text.FromString(h)
	}
	if from, err := env.AddressList("From"); err == nil && len(from) > 0 {
		m.From = Address{Name: strings.TrimSpace(from[0].Name), Email: strings.ToLower(strings.TrimSpace(from[0].Address))}
		m.singleFrom = len(from) == 1 && len(env.GetHeaderValues("From")) == 1
	}
	m.To = addresses(env, "To")
	m.Cc = addresses(env, "Cc")
	m.replyTo = addresses(env, "Reply-To")
	if d, err := env.Date(); err == nil {
		m.Date = d
	}
	for _, h := range keptHeaders {
		if v := strings.TrimSpace(env.GetHeader(h)); v != "" {
			m.Headers[h] = v
		}
	}
	for _, ar := range env.GetHeaderValues("Authentication-Results") {
		m.AllAuthResults = append(m.AllAuthResults, strings.TrimSpace(ar))
	}
	if len(m.AllAuthResults) > 0 {
		m.AuthResults = m.AllAuthResults[0]
	}
	m.headerValues = env.GetHeaderValues
	m.listed = slices.ContainsFunc(env.GetHeaderKeys(), func(key string) bool { return strings.HasPrefix(strings.ToLower(key), "list-") })
	m.DKIMSignatures = env.GetHeaderValues("DKIM-Signature")
	m.Probe = strings.TrimSpace(env.GetHeader(ProbeHeader))
	m.MigrationProbe = strings.TrimSpace(env.GetHeader(MigrationProbeHeader))
	m.Auto = Automatic(m.Headers, m.From.Email)
	m.Attachments = attachments(env)
	if env.Root != nil {
		m.Bounce = parseBounce(env.Root)
		m.Feedback = parseFeedback(env.Root)
	}
	if m.Bounce != nil || m.Feedback != nil {
		m.Auto = true
	}
	return m, nil
}

// ReplyToAddress is the address of the mail's Reply-To when it names exactly one.
func (m *Message) ReplyToAddress() (string, bool) {
	if len(m.replyTo) != 1 || m.headerValues == nil || len(m.headerValues("Reply-To")) != 1 {
		return "", false
	}
	return m.replyTo[0].Email, m.replyTo[0].Email != ""
}

// OnlyBetween reports mail one person wrote to us alone: To or Cc names us, To, Cc and Bcc name nobody but us and the sender, and
// the answer is asked for at the sender's address. No mail with a List header is such. A header that cannot be read, or comes twice, may name somebody.
func (m *Message) OnlyBetween(sender string, ours func(string) bool) bool {
	if m.headerValues == nil || m.listed {
		return false
	}
	named := false
	for _, h := range []struct {
		key  string
		list []Address
	}{{"To", m.To}, {"Cc", m.Cc}, {"Bcc", nil}, {"Reply-To", m.replyTo}} {
		values := m.headerValues(h.key)
		if len(values) > 1 || len(values) == 1 && len(h.list) == 0 {
			return false
		}
		for _, a := range h.list {
			us := h.key != "Reply-To" && ours(a.Email)
			if !us && !strings.EqualFold(a.Email, sender) {
				return false
			}
			named = named || us
		}
	}
	return named
}

func addresses(env *enmime.Envelope, key string) []Address {
	list, err := env.AddressList(key)
	if err != nil {
		return nil
	}
	out := make([]Address, 0, len(list))
	for _, a := range list {
		out = append(out, Address{Name: strings.TrimSpace(a.Name), Email: strings.ToLower(strings.TrimSpace(a.Address))})
	}
	return out
}

func attachments(env *enmime.Envelope) []Attachment {
	var out []Attachment
	seen := map[*enmime.Part]bool{}
	add := func(p *enmime.Part, inline bool) {
		if seen[p] || len(p.Content) == 0 {
			return
		}
		seen[p] = true
		ct := strings.ToLower(p.ContentType)
		if p.FileName == "" && (ct == "text/plain" || ct == "text/html" || strings.HasPrefix(ct, "message/") || strings.HasPrefix(ct, "text/rfc822")) {
			return
		}
		out = append(out, Attachment{
			Filename: p.FileName, ContentType: ct, ContentID: strings.Trim(p.ContentID, "<> "), Inline: inline, Data: p.Content,
		})
	}
	for _, p := range env.Attachments {
		add(p, false)
	}
	for _, p := range env.Inlines {
		add(p, true)
	}
	for _, p := range env.OtherParts {
		add(p, p.ContentID != "")
	}
	return dropNamelessCopies(out)
}

func (a Attachment) calendar() bool {
	return a.ContentType == "text/calendar" || a.ContentType == "application/ics"
}

// maxCalendarCopies bounds how many named and how many nameless calendar parts are compared; a real
// invitation has one of each.
const maxCalendarCopies = 10

// dropNamelessCopies leaves out an invitation sent as a nameless body part when it is also attached
// as a file, the way Google Calendar sends it.
func dropNamelessCopies(atts []Attachment) []Attachment {
	text := func(a Attachment) []byte {
		return bytes.TrimSpace(bytes.ReplaceAll(a.Data, []byte("\r\n"), []byte("\n")))
	}
	nameless := func(a Attachment) bool { return a.Filename == "" && a.calendar() }
	if !slices.ContainsFunc(atts, nameless) {
		return atts
	}
	var named [][]byte
	for _, a := range atts {
		if len(named) < maxCalendarCopies && a.Filename != "" && a.calendar() {
			named = append(named, text(a))
		}
	}
	compared := 0
	return slices.DeleteFunc(atts, func(a Attachment) bool {
		if len(named) == 0 || compared == maxCalendarCopies || !nameless(a) {
			return false
		}
		compared++
		t := text(a)
		return slices.ContainsFunc(named, func(n []byte) bool { return bytes.Equal(n, t) })
	})
}

// HeaderSender reads only the header of raw: the From address when there is exactly one, and the
// Authentication-Results values in order, so that limits apply before the body is parsed.
func HeaderSender(raw []byte) (from string, authResults []string) {
	msg, err := mail.ReadMessage(bytes.NewReader(raw))
	if err != nil {
		return "", nil
	}
	if list, err := msg.Header.AddressList("From"); err == nil && len(list) == 1 && len(msg.Header["From"]) == 1 {
		from = strings.ToLower(strings.TrimSpace(list[0].Address))
	}
	for _, v := range msg.Header["Authentication-Results"] {
		authResults = append(authResults, strings.TrimSpace(v))
	}
	return from, authResults
}

// DMARC is the message's trusted DMARC verdict; a pass counts only for a message with exactly one
// From address, the only kind DMARC defines (RFC 7489 §6.6.1).
func (m *Message) DMARC(authservID string) string {
	v := TrustedDMARC(m.AllAuthResults, authservID)
	if v == DMARCPass && !m.singleFrom {
		return DMARCUnknown
	}
	return v
}

// TrustedDMARC is the DMARC verdict of the topmost Authentication-Results only when its authserv-id
// is authservID; when several carry that id a sender added one, so only a fail among them counts.
func TrustedDMARC(authResults []string, authservID string) string {
	trusted, ok := trustedAuthResults(authResults, authservID)
	if !ok {
		return DMARCUnknown
	}
	if len(trusted) == 1 {
		return DMARCResult(trusted[0])
	}
	for _, ar := range trusted {
		if DMARCResult(ar) == DMARCFail {
			return DMARCFail
		}
	}
	return DMARCUnknown
}

func trustedAuthResults(authResults []string, authservID string) ([]string, bool) {
	if authservID == "" || len(authResults) == 0 || !strings.EqualFold(AuthservID(authResults[0]), authservID) {
		return nil, false
	}
	var out []string
	for _, ar := range authResults {
		if strings.EqualFold(AuthservID(ar), authservID) {
			out = append(out, ar)
		}
	}
	return out, true
}

// AuthservID is the authserv-id that starts an Authentication-Results value (RFC 8601).
func AuthservID(authResults string) string {
	parts, _ := authResInfo(authResults)
	if f := strings.Fields(parts[0]); len(f) > 0 {
		return f[0]
	}
	return ""
}

// authResInfo splits an Authentication-Results value at the semicolons between its resinfo, drops
// comments and turns each quoted string into a lone '"', so nothing written inside one can read as a
// method or a result. ok is false when a comment or a quoted string is left open.
func authResInfo(v string) (parts []string, ok bool) {
	var b strings.Builder
	depth, quoted := 0, false
	for i := 0; i < len(v); i++ {
		c := v[i]
		switch {
		case quoted:
			if c == '\\' {
				i++
			} else if c == '"' {
				quoted = false
			}
		case depth > 0:
			switch c {
			case '\\':
				i++
			case '(':
				depth++
			case ')':
				depth--
			}
		case c == '"':
			quoted = true
			b.WriteByte('"')
		case c == '(':
			depth = 1
			b.WriteByte(' ')
		case c == ';':
			parts = append(parts, b.String())
			b.Reset()
		default:
			b.WriteByte(c)
		}
	}
	return append(parts, b.String()), !quoted && depth == 0
}

type authResult struct{ method, result string }

// resinfo is one result per RFC 8601 §2.2 after authResInfo: methodspec, an optional reasonspec and
// propspecs only, so text the sender put into an unquoted local part rarely reads as one.
var resinfo = regexp.MustCompile(`^\s*([A-Za-z0-9][A-Za-z0-9-]*)\s*(?:/\s*[0-9]+\s*)?=\s*([A-Za-z0-9][A-Za-z0-9-]*)` +
	`(?:\s+(?i:reason)\s*=\s*(?:"|[^\s"=]+))?` +
	`(?:\s+[A-Za-z0-9][A-Za-z0-9-]*\s*\.\s*[A-Za-z0-9][A-Za-z0-9_.-]*\s*=\s*\S*)*\s*$`)

// parseAuthResults reads the method=result that starts each resinfo (RFC 8601 §2.2). Reasons and
// properties such as smtp.mailfrom or header.i carry values the sender chose and are never read.
func parseAuthResults(v string) ([]authResult, bool) {
	parts, ok := authResInfo(v)
	if !ok || len(strings.Fields(parts[0])) == 0 {
		return nil, false
	}
	var out []authResult
	for _, p := range parts[1:] {
		switch strings.ToLower(strings.TrimSpace(p)) {
		case "", "none":
			continue
		}
		m := resinfo.FindStringSubmatch(p)
		if m == nil {
			return nil, false
		}
		out = append(out, authResult{strings.ToLower(m[1]), strings.ToLower(m[2])})
	}
	return out, true
}

// DMARCResult is the dmarc result of one Authentication-Results value. A value that does not parse
// is unknown; when it carries several dmarc results, a fail among them wins and any disagreement
// otherwise is unknown.
func DMARCResult(authResults string) string {
	results, ok := parseAuthResults(authResults)
	if !ok {
		return DMARCUnknown
	}
	verdict := ""
	for _, r := range results {
		if r.method != "dmarc" {
			continue
		}
		switch {
		case r.result == "fail":
			return DMARCFail
		case verdict == "":
			verdict = r.result
		case verdict != r.result:
			verdict = "mixed"
		}
	}
	switch verdict {
	case "pass":
		return DMARCPass
	case "none":
		return DMARCNone
	}
	return DMARCUnknown
}

func headerToken(v string) string {
	v, _, _ = strings.Cut(v, ";")
	return strings.ToLower(strings.TrimSpace(v))
}

// Automatic reports mail that must never trigger an automatic message: auto-replies, bulk and
// list mail, and reports from mail systems.
func Automatic(h map[string]string, from string) bool {
	if v, ok := h["Auto-Submitted"]; ok && headerToken(v) != "no" {
		return true
	}
	switch headerToken(h["Precedence"]) {
	case "bulk", "junk", "list", "auto_reply":
		return true
	}
	if h["X-Autoreply"] != "" || h["X-Autorespond"] != "" || h["List-Id"] != "" {
		return true
	}
	if v, ok := h["X-Auto-Response-Suppress"]; ok && headerToken(v) != "none" {
		return true
	}
	if rp, ok := h["Return-Path"]; ok && strings.TrimSpace(rp) == "<>" {
		return true
	}
	local, _, _ := strings.Cut(from, "@")
	switch local {
	case "mailer-daemon", "postmaster":
		return true
	}
	return false
}

// MachineSenderPattern matches the lowercase local part of an address that a program writes from.
// Postgres reads it the same way.
const MachineSenderPattern = `(^|[-_.+])(no[-_.+]?reply|do[-_.+]?not[-_.+]?reply|notifications?|notify|alerts?|mailer[-_.+]daemon|newsletter|bounces?)($|[-_.+])`

var machineSender = regexp.MustCompile(MachineSenderPattern)

func machineAddress(addr string) bool {
	local, _, _ := strings.Cut(strings.ToLower(addr), "@")
	return machineSender.MatchString(local)
}

// MachineSent reports mail no person wrote. It only files mail; what may be answered automatically
// is Auto's question. otherSigns are the ones outside the message, such as a null envelope sender.
// A contact form writes from a machine's address with the person in Reply-To, and people write to a
// discussion list (List-Post), so there the usual list headers say nothing about the sender.
func (m *Message) MachineSent(from string, otherSigns bool) bool {
	if m.Bounce != nil || m.Feedback != nil {
		return true
	}
	unsubscribe := m.Headers["List-Unsubscribe"] != ""
	if machineAddress(from) {
		submitted, ok := m.Headers["Auto-Submitted"]
		precedence := headerToken(m.Headers["Precedence"])
		declared := unsubscribe || (ok && headerToken(submitted) != "no") || precedence == "bulk" || precedence == "junk"
		return declared || !m.repliesToPerson(from)
	}
	headers := m.Headers
	if headers["List-Post"] != "" {
		unsubscribe = false
		headers = maps.Clone(headers)
		delete(headers, "List-Id")
		if headerToken(headers["Precedence"]) == "list" {
			delete(headers, "Precedence")
		}
	}
	return unsubscribe || otherSigns || Automatic(headers, from)
}

func (m *Message) repliesToPerson(from string) bool {
	return len(m.replyTo) == 1 && m.replyTo[0].Email != "" && !strings.EqualFold(m.replyTo[0].Email, from) && !machineAddress(m.replyTo[0].Email)
}

// FromList reports mail a mailing list or a bulk sender distributed, by any of its List headers.
func (m *Message) FromList() bool {
	for _, h := range []string{"List-Id", "List-Post", "List-Unsubscribe", "List-Help", "List-Subscribe", "List-Owner", "List-Archive"} {
		if m.headerValues != nil && len(m.headerValues(h)) > 0 {
			return true
		}
	}
	return false
}

// HasHeader reports whether the message carries the header with that value, both compared without case.
func (m *Message) HasHeader(name, value string) bool {
	if m.headerValues == nil {
		return false
	}
	for _, v := range m.headerValues(name) {
		if strings.EqualFold(strings.TrimSpace(v), value) {
			return true
		}
	}
	return false
}

func NormalizeID(v string) string {
	v = strings.TrimSpace(v)
	if i := strings.IndexByte(v, '<'); i >= 0 {
		if j := strings.IndexByte(v[i:], '>'); j > 0 {
			v = v[i+1 : i+j]
		}
	}
	return strings.TrimSpace(v)
}

var bracketed = regexp.MustCompile(`<([^<>\s]+)>`)

func ParseIDList(v string) []string {
	var out []string
	matches := bracketed.FindAllStringSubmatch(v, -1)
	if len(matches) == 0 {
		for _, f := range strings.Fields(v) {
			if strings.Contains(f, "@") {
				out = append(out, strings.Trim(f, "<>,"))
			}
		}
		return out
	}
	for _, m := range matches {
		out = append(out, m[1])
	}
	return out
}

const (
	maxInboundRefs = 50
	maxInReplyTo   = 5
	maxIDBytes     = 998
	idHeaderScan   = 64 << 10
)

// boundedIDs reads at most the first and last idHeaderScan bytes of an id list header and keeps
// its first `first` and last `last` ids of at most 998 bytes: a thread needs its root and its
// recent parents, and a header of millions of ids would cost seconds and gigabytes.
func boundedIDs(v string, first, last int) []string {
	if len(v) > 2*idHeaderScan {
		v = v[:idHeaderScan] + " " + v[len(v)-idHeaderScan:]
	}
	var ids []string
	for _, id := range ParseIDList(v) {
		if len(id) <= maxIDBytes {
			ids = append(ids, id)
		}
	}
	if len(ids) <= first+last {
		return ids
	}
	return append(ids[:first:first], ids[len(ids)-last:]...)
}

func FormatID(id string) string { return "<" + id + ">" }

func ParseAddress(s string) (Address, bool) {
	a, err := mail.ParseAddress(strings.TrimSpace(s))
	if err != nil {
		return Address{}, false
	}
	return Address{Name: a.Name, Email: strings.ToLower(a.Address)}, true
}
